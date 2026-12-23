import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, getToken, setToken } from "./http";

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
  await expect(api.GET("/api/v1/devices")).resolves.toEqual([]);
  const request = new Request(...fetchMock.mock.calls[0]);
  expect(request.headers.get("Authorization")).toBe("Bearer secret");
});

test("an expired session drops the token", async () => {
  respond(401, { error: "Token invalide" });
  await expect(api.GET("/api/v1/devices")).rejects.toThrow("Non autorisé");
  expect(getToken()).toBeNull();
});

test("a refused login reports the server's message", async () => {
  respond(401, { error: "Identifiants incorrects" });
  await expect(
    api.POST("/api/v1/auth/login", { body: { username: "admin", password: "wrong" } }),
  ).rejects.toThrow("Identifiants incorrects");
});

test("validation errors name their field", async () => {
  respond(400, { error: { formErrors: [], fieldErrors: { url: ["Invalid url"] } } });
  await expect(
    api.PATCH("/api/v1/rules/{id}", { params: { path: { id: "1" } }, body: {} }),
  ).rejects.toThrow("url : Invalid url");
});

test("an error without a readable body has a default message", async () => {
  respond(500, null);
  await expect(api.GET("/api/v1/devices")).rejects.toThrow("Erreur serveur");
});

test("a proxy's error page has a default message", async () => {
  vi.stubGlobal("fetch", () =>
    Promise.resolve(new Response("<h1>Bad Gateway</h1>", { status: 502 })),
  );
  await expect(api.GET("/api/v1/devices")).rejects.toThrow("Erreur serveur");
});
