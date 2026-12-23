import { expect, test } from "@playwright/test";
import { login, open } from "./navigation";
import { MyDns, PASSWORD } from "./server";

const mydns = new MyDns();
const problems: string[] = [];

test.beforeAll(() => mydns.start());
test.afterAll(() => mydns.stop());

test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });
});

test("the log retention is only saved with the button", async ({ page }) => {
  await login(page, mydns.url);
  await open(page, "Paramètres");
  const patches: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH") patches.push(request.postDataJSON());
  });
  const retention = page.getByLabel("Rétention des logs (jours)");
  await retention.fill("");
  await retention.pressSequentially("30");
  await expect(retention).toHaveValue("30");
  expect(patches).toEqual([]);
  await page.getByRole("button", { name: "Sauvegarder" }).click();
  await expect.poll(() => patches).toEqual([{ logRetentionDays: 30 }]);
  await page.reload();
  await expect(retention).toHaveValue("30");
  expect(problems).toEqual([]);
});

test("a failed action shows its error until it is dismissed", async ({ page }) => {
  await login(page, mydns.url);
  await open(page, "Paramètres");
  await page.getByLabel("Rate limit (req/s par IP)").fill("1");
  await page.getByRole("button", { name: "Sauvegarder" }).click();
  await expect(page.getByRole("alert")).toContainText("rateLimitPerIp");
  await page.getByRole("button", { name: "Fermer le message" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(problems).toEqual([`400 ${mydns.url}/api/v1/settings`]);
});

test("a refused blocklist shows its error in the form", async ({ page }) => {
  await login(page, mydns.url);
  await open(page, "Listes de blocage");
  await page.getByRole("button", { name: "Ajouter" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nom").fill("Invalide");
  await dialog.getByLabel("URL").fill("invalide");
  await dialog.getByRole("button", { name: "Créer" }).click();
  await expect(dialog.getByRole("alert")).toContainText("url");
  expect(problems).toEqual([`400 ${mydns.url}/api/v1/blocklists/sources`]);
});

test("changing the password confirms it on the page", async ({ page }) => {
  await login(page, mydns.url);
  await open(page, "Paramètres");
  await page.getByLabel("Mot de passe actuel").fill(PASSWORD);
  await page.getByLabel("Nouveau mot de passe").fill(PASSWORD);
  await page.getByRole("button", { name: "Changer le mot de passe" }).click();
  await expect(page.getByRole("status")).toHaveText("Mot de passe mis à jour");
  await expect(page.getByLabel("Mot de passe actuel")).toHaveValue("");
  expect(problems).toEqual([]);
});
