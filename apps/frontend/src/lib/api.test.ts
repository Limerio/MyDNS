import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, getToken, setToken } from "./api";

const respond = (status: number, body: unknown) => {
  const fetchMock = vi.fn<typeof fetch>(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status })),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

beforeEach(() => setToken("secret"));
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

test("sends the token", async () => {
  const fetchMock = respond(200, []);
  await expect(api.devices()).resolves.toEqual([]);
  const headers = new Headers(fetchMock.mock.calls[0][1]?.headers);
  expect(headers.get("Authorization")).toBe("Bearer secret");
});

test("an expired session drops the token", async () => {
  respond(401, { error: "Token invalide" });
  await expect(api.devices()).rejects.toThrow("Non autorisé");
  expect(getToken()).toBeNull();
});

test("a refused login reports the server's message", async () => {
  respond(401, { error: "Identifiants incorrects" });
  await expect(api.login("admin", "wrong")).rejects.toThrow("Identifiants incorrects");
});

test("validation errors name their field", async () => {
  respond(400, { error: { formErrors: [], fieldErrors: { url: ["Invalid url"] } } });
  await expect(api.updateRule("1", {})).rejects.toThrow("url : Invalid url");
});

test("an error without a readable body has a default message", async () => {
  respond(500, null);
  await expect(api.devices()).rejects.toThrow("Erreur serveur");
});
