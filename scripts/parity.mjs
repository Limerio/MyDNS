import { execFileSync, spawn } from "node:child_process";
import { createSocket } from "node:dgram";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

const root = new URL("..", import.meta.url).pathname;
const requireBackend = createRequire(join(root, "apps/backend/package.json"));
const { MongoClient } = requireBackend("mongodb");
const dnsPacket = requireBackend("dns-packet");

const HOSTS = "127.0.0.1 localhost\n0.0.0.0 ads.example\n0.0.0.0 tracker.example\n";
const UNKNOWN_ID = "0123456789abcdef01234567";
const cleanups = [];

function start(command, args, env) {
  const child = spawn(command, args, { cwd: root, env: { PATH: process.env.PATH, ...env } });
  let logs = "";
  child.stdout.on("data", (chunk) => (logs += chunk));
  child.stderr.on("data", (chunk) => (logs += chunk));
  cleanups.push(() => child.kill());
  return () => logs;
}

async function until(what, check, logs = () => "") {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (await check().catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`timed out waiting for ${what}\n${logs()}`);
}

async function startMongo() {
  const image = process.env.MONGO_IMAGE ?? "mongo:4.4.18";
  const id = execFileSync("docker", ["run", "--rm", "-d", "-P", image], { encoding: "utf8" }).trim();
  cleanups.push(() => execFileSync("docker", ["stop", "-t", "1", id]));
  const port = execFileSync("docker", ["port", id, "27017"], { encoding: "utf8" }).match(/:(\d+)/)[1];
  const client = new MongoClient(`mongodb://127.0.0.1:${port}`, { serverSelectionTimeoutMS: 3000 });
  await until("MongoDB", async () => (await client.db("admin").command({ ping: 1 })).ok === 1);
  cleanups.push(() => client.close());
  return { client, uri: (name) => `mongodb://127.0.0.1:${port}/${name}` };
}

async function startLists() {
  const server = createServer((_request, response) => response.end(HOSTS));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(() => server.close());
  return `http://127.0.0.1:${server.address().port}/hosts`;
}

async function startBackend(name, mongo, listUrl, httpPort, dnsPort, command, args) {
  await mongo.client.db(name).collection("blocklist_sources").insertOne({
    name: "Local",
    url: listUrl,
    enabled: true,
    format: "hosts",
    schedule: "daily",
    lastSyncAt: null,
    lastSyncStatus: "pending",
    entryCount: 0,
  });
  const dataDir = mkdtempSync(join(tmpdir(), "mydns-parity-"));
  cleanups.push(() => rmSync(dataDir, { recursive: true, force: true }));
  const logs = start(command, args, {
    DB_BACKEND: "mongodb",
    MONGODB_URI: mongo.uri(name),
    HTTP_PORT: String(httpPort),
    DNS_PORT: String(dnsPort),
    DNS_BIND: "127.0.0.1",
    DATA_DIR: dataDir,
    ADMIN_PASSWORD: "changeme",
    JWT_SECRET: "parity",
    NODE_ENV: "production",
  });
  const url = `http://127.0.0.1:${httpPort}`;
  await until(name, async () => (await fetch(`${url}/health`)).ok, logs);
  return { name, url, dnsPort, token: "", ids: {} };
}

async function request(backend, method, path, body) {
  const response = await fetch(backend.url + path.replace(/\{(\w+)\}/g, (_, key) => backend.ids[key]), {
    method,
    headers: {
      ...(backend.token && { Authorization: `Bearer ${backend.token}` }),
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {}
  return { status: response.status, headers: response.headers, body: parsed };
}

function askDns(backend, name, type) {
  const socket = createSocket("udp4");
  const query = dnsPacket.encode({ id: 7, type: "query", flags: 0, questions: [{ name, type }] });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${backend.name}: no DNS answer`)), 5000);
    socket.on("message", (message) => {
      clearTimeout(timer);
      socket.close();
      resolve(dnsPacket.decode(message));
    });
    socket.send(query, backend.dnsPort, "127.0.0.1");
  });
}

const TIMESTAMP = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g;
const VOLATILE = { token: "string", uptime: "number", memoryUsage: "object", port: "number", responseTimeMs: "number" };

function normalize(value, key = "") {
  if (key in VOLATILE && typeof value === VOLATILE[key]) {
    return value && typeof value === "object" ? Object.keys(value).sort() : `<${key}>`;
  }
  if (Array.isArray(value)) return value.map((item) => normalize(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normalize(v, k)]));
  }
  if (typeof value !== "string") return value;
  return value.replace(TIMESTAMP, "<time>").replace(/^[0-9a-f]{24}$/, "<id>");
}

const COMPARED_HEADERS = [
  "content-type",
  "content-disposition",
  "content-security-policy",
  "permissions-policy",
  "referrer-policy",
  "x-content-type-options",
  "x-frame-options",
  "x-xss-protection",
];

function comparable(response) {
  const headers = Object.fromEntries(
    COMPARED_HEADERS.map((name) => [
      name,
      response.headers.get(name)?.toLowerCase().replace(/;\s*charset=utf-8$/, "") ?? null,
    ]),
  );
  return { status: response.status, headers, body: normalize(response.body) };
}

let failures = 0;
let checks = 0;

function compare(label, node, rust) {
  checks++;
  if (isDeepStrictEqual(node, rust)) return console.log(`  same  ${label}`);
  failures++;
  console.log(`  DIFF  ${label}`);
  console.log(`        node ${JSON.stringify(node)}`);
  console.log(`        rust ${JSON.stringify(rust)}`);
}

async function run() {
  const mongo = await startMongo();
  const lists = await startLists();
  const node = await startBackend("node", mongo, lists, 3410, 5410, process.execPath, [
    "apps/backend/dist/index.js",
  ]);
  const rust = await startBackend("rust", mongo, lists, 3411, 5411, "target/debug/mydns", []);
  const both = async (action) => [await action(node), await action(rust)];
  const same = async (method, path, body, remember) => {
    const [a, b] = await both((backend) => request(backend, method, path, body));
    compare(`${method} ${path} ${body === undefined ? "" : JSON.stringify(body)}`, comparable(a), comparable(b));
    if (remember) {
      node.ids[remember] = a.body._id;
      rust.ids[remember] = b.body._id;
    }
    return [a, b];
  };

  await until("the first sync", async () => {
    const { token } = (await request(rust, "POST", "/api/v1/auth/login", { username: "admin", password: "changeme" })).body;
    rust.token = token;
    return (await request(rust, "GET", "/api/v1/blocklists/status")).body.entryCount === 3;
  });
  rust.token = "";

  console.log("Authentication");
  await same("GET", "/health");
  await same("GET", "/api/v1/auth/me");
  await same("POST", "/api/v1/auth/login", {});
  await same("POST", "/api/v1/auth/login", { username: "admin", password: "wrong" });
  const [a, b] = await same("POST", "/api/v1/auth/login", { username: "admin", password: "changeme" });
  node.token = "wrong";
  rust.token = "wrong";
  await same("GET", "/api/v1/auth/me");
  node.token = a.body.token;
  rust.token = b.body.token;
  await same("GET", "/api/v1/auth/me");

  console.log("Settings");
  await same("GET", "/api/v1/settings");
  await same("PATCH", "/api/v1/settings", { cacheMaxEntries: 500, logRetentionDays: 14, extra: 1 });
  await same("PATCH", "/api/v1/settings", { upstreams: [], cacheMaxEntries: 1, cacheMaxTtl: 1.5, rateLimitPerIp: "9" });
  await same("PATCH", "/api/v1/settings", { upstreams: [1, "x"], blockResponse: "drop", logBlockedOnly: null });
  await same("PATCH", "/api/v1/settings", []);
  await same("POST", "/api/v1/settings/password", { currentPassword: "", newPassword: "short" });
  await same("POST", "/api/v1/settings/password", { currentPassword: "nope", newPassword: "long enough" });
  await same("POST", "/api/v1/settings/password", { currentPassword: "changeme", newPassword: "long enough" });

  console.log("Rules");
  await same("POST", "/api/v1/rules", { type: "deny", pattern: "denied.example" }, "rule");
  await same("POST", "/api/v1/rules", { type: "allow", pattern: "*.ok.tracker.example", patternType: "wildcard", comment: "é", priority: 2 }, "other");
  await same("POST", "/api/v1/rules", { type: "deny", pattern: "^re\\d+\\.", patternType: "regex", comment: null }, "regex");
  await same("POST", "/api/v1/rules", { type: "nope", pattern: "", enabled: 1, priority: 0.5, comment: 3 });
  await same("POST", "/api/v1/rules", { pattern: "x".repeat(254) });
  await same("GET", "/api/v1/rules");
  await same("GET", "/api/v1/rules?type=allow");
  await same("PATCH", "/api/v1/rules/{rule}", { comment: "why", enabled: true });
  await same("PATCH", "/api/v1/rules/{rule}", { type: null });
  await same("PATCH", `/api/v1/rules/${UNKNOWN_ID}`, { enabled: false });
  await same("DELETE", `/api/v1/rules/${UNKNOWN_ID}`);

  console.log("DNS");
  const questions = [
    ["ads.example", "A"],
    ["ads.example", "AAAA"],
    ["ads.example", "TXT"],
    ["sub.ads.example", "A"],
    ["denied.example", "A"],
    ["deep.denied.example", "A"],
    ["re42.example", "A"],
    ["localhost", "A"],
  ];
  const summary = ({ rcode, flag_qr, flag_ra, questions, answers }) => ({ rcode, flag_qr, flag_ra, questions, answers });
  const dns = async () => {
    for (const [name, type] of questions) {
      const [a, b] = await both((backend) => askDns(backend, name, type));
      compare(`${name} ${type}`, summary(a), summary(b));
    }
  };
  await dns();
  await same("PATCH", "/api/v1/settings", { blockResponse: "nxdomain" });
  await dns();
  await new Promise((resolve) => setTimeout(resolve, 4500));

  console.log("Queries and statistics");
  const sorted = (key) => (response) => {
    const list = response.body.items ?? response.body;
    list.sort((x, y) => (key(x) < key(y) ? -1 : 1));
    return comparable(response);
  };
  const sameSorted = async (path, key) => {
    const [a, b] = await both((backend) => request(backend, "GET", path));
    compare(`GET ${path}`, sorted(key)(a), sorted(key)(b));
  };
  const byLog = (log) => `${log.domain} ${log.qtype}`;
  await sameSorted("/api/v1/queries", byLog);
  await sameSorted("/api/v1/queries?domain=ADS&action=blocked&limit=100", byLog);
  await same("GET", "/api/v1/queries?limit=3&page=99");
  await same("GET", "/api/v1/queries?action=nope");
  await same("GET", "/api/v1/queries?limit=501");
  await same("GET", "/api/v1/queries?from=yesterday");
  await same("GET", "/api/v1/queries/export?domain=nothing");
  await same("GET", "/api/v1/stats/overview");
  await same("GET", "/api/v1/stats/timeline");
  await same("GET", "/api/v1/stats/timeline?period=7d");
  await sameSorted("/api/v1/stats/top/domains", (entry) => entry.domain);
  await sameSorted("/api/v1/stats/top/blocked?limit=50", (entry) => entry.domain);
  await same("GET", "/api/v1/stats/top/clients");

  console.log("Devices");
  const [devicesA, devicesB] = await same("GET", "/api/v1/devices");
  node.ids.device = devicesA.body[0]._id;
  rust.ids.device = devicesB.body[0]._id;
  await same("GET", "/api/v1/devices/{device}");
  await same("PATCH", "/api/v1/devices/{device}", { alias: "Laptop", tags: ["lan"] });
  await same("PATCH", "/api/v1/devices/{device}", { alias: "x".repeat(101), tags: ["y".repeat(51), 2] });
  await same("PATCH", "/api/v1/devices/{device}", { alias: null });
  await same("GET", `/api/v1/devices/${UNKNOWN_ID}`);
  await same("GET", `/api/v1/devices/${UNKNOWN_ID}/queries`);
  await same("GET", "/api/v1/devices/{device}/queries?limit=1&page=99");

  console.log("Blocklists");
  await same("GET", "/api/v1/blocklists/sources");
  await same("POST", "/api/v1/blocklists/sources", { name: "", url: "nope", format: "csv" });
  await same("POST", "/api/v1/blocklists/sources", { name: "Second", url: lists, format: "hosts" }, "source");
  await same("PATCH", "/api/v1/blocklists/sources/{source}", { name: "Renamed", schedule: "manual" });
  await same("PATCH", `/api/v1/blocklists/sources/${UNKNOWN_ID}`, { enabled: false });
  await same("POST", "/api/v1/blocklists/sources/{source}/sync");
  await same("POST", "/api/v1/blocklists/sync-all");
  await same("GET", "/api/v1/blocklists/status");
  await same("DELETE", "/api/v1/blocklists/sources/{source}");
  await same("DELETE", "/api/v1/blocklists/sources/{source}");

  console.log("System and frontend");
  await same("GET", "/api/v1/system/info");
  await same("POST", "/api/v1/system/cache/flush");
  await same("GET", "/");
  await same("GET", "/requetes");
  await same("DELETE", "/api/v1/rules/{rule}");
  await same("DELETE", "/api/v1/queries");
}

try {
  await run();
  console.log(`\n${checks - failures} of ${checks} comparisons are identical`);
  process.exitCode = failures ? 1 : 0;
} finally {
  for (const cleanup of cleanups.reverse()) await cleanup();
}
