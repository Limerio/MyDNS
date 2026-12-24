import { expect, test } from "@playwright/test";
import { login, open } from "./navigation";
import { MyDns } from "./server";

const mydns = new MyDns();
const problems: string[] = [];

const LOG_FLUSH_MS = 2500;

test.beforeAll(async () => {
  await mydns.start();
  await mydns.resolve("ads.example");
  await mydns.resolve("www.example");
  await new Promise((resolve) => setTimeout(resolve, LOG_FLUSH_MS));
});
test.afterAll(() => mydns.stop());

test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });
});

test("the query log can be narrowed to a client, and its filters cleared", async ({ page }) => {
  await login(page, mydns.url);
  await open(page, "Requêtes DNS");
  const client = page.getByRole("combobox", { name: "Filtrer par client" });
  await client.fill("127");
  await page.getByRole("option", { name: "127.0.0.1" }).click();
  await expect(client).toHaveValue("127.0.0.1");
  await expect(page.getByText("ads.example").first()).toBeVisible();
  await page.getByPlaceholder("Filtrer par domaine…").fill("nothing-like-this");
  await page.getByRole("button", { name: "Rechercher" }).click();
  await expect(page.getByText("Aucun résultat")).toBeVisible();
  await page.getByRole("button", { name: "Effacer les filtres" }).click();
  await expect(client).toHaveValue("");
  await expect(page.getByPlaceholder("Filtrer par domaine…")).toHaveValue("");
  await expect(page.getByText("ads.example").first()).toBeVisible();
  expect(problems).toEqual([]);
});

test("the query log can be sorted and fits the screen", async ({ page }) => {
  await login(page, mydns.url);
  await open(page, "Requêtes DNS");
  const domains = page.locator("span[title$='.example']");
  await page.getByRole("button", { name: "Domaine" }).click();
  await expect(domains.first()).toHaveText("ads.example");
  await page.getByRole("button", { name: /Domaine.*tri croissant/ }).click();
  await expect(domains.first()).toHaveText("www.example");
  await page.getByRole("button", { name: "Temps" }).click();
  await expect(page.getByRole("button", { name: /Temps.*tri décroissant/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Suivant" })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(900);
  expect(problems).toEqual([]);
});

test("statistics can cover a chosen period", async ({ page }) => {
  await login(page, mydns.url);
  await open(page, "Statistiques");
  await page.getByRole("tab", { name: "90 jours" }).click();
  await expect(page.getByText(/conservées 7 jours/)).toBeVisible();
  await expect(page.getByText("ads.example").first()).toBeVisible();
  await page.getByRole("button", { name: "Personnalisé" }).click();
  const calendar = page.getByRole("dialog", { name: "Choisir une période" });
  await calendar.getByRole("button", { name: /précédent/i }).click();
  const days = calendar.getByRole("gridcell").getByRole("button");
  await days.nth(2).click();
  await days.nth(5).click();
  await calendar.getByRole("button", { name: "Appliquer" }).click();
  await expect(page.getByText("Aucun domaine")).toBeVisible();
  await page.getByRole("tab", { name: "24 heures" }).click();
  await expect(page.getByText("ads.example").first()).toBeVisible();
  expect(problems).toEqual([]);
});

test("the theme button switches the theme and keeps it", async ({ page }) => {
  await login(page, mydns.url);
  const theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  await page.getByRole("button", { name: "Changer de thème" }).click();
  await expect.poll(theme).toBe("light");
  await page.reload();
  await expect.poll(theme).toBe("light");
  expect(problems).toEqual([]);
});

test("every setting fits the screen", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 768 });
  await login(page, mydns.url);
  await open(page, "Paramètres");
  await expect(page.getByText("Requêtes totales")).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(768);
  expect(problems).toEqual([]);
});

test("field errors move nothing", async ({ page }) => {
  await login(page, mydns.url);
  await open(page, "Paramètres");
  const save = page.getByRole("button", { name: "Sauvegarder" });
  const flush = page.getByRole("button", { name: "Vider le cache DNS" });
  await expect(page.getByLabel(/Rétention/)).not.toHaveValue("");
  const before = [await save.boundingBox(), await flush.boundingBox()];
  await page.getByLabel(/Rétention/).fill("400");
  await page.getByRole("button", { name: "Changer le mot de passe" }).click();
  await page.getByLabel(/Rétention/).press("Enter");
  await expect(page.getByRole("alert")).toHaveCount(3);
  expect([await save.boundingBox(), await flush.boundingBox()]).toEqual(before);
  expect(problems).toEqual([]);
});

test("a long list of sources scrolls in its card and only draws what is visible", async ({
  page,
}) => {
  await login(page, mydns.url);
  await page.route(/blocklists\/sources$/, (route) =>
    route.fulfill({
      json: Array.from({ length: 300 }, (_, index) => ({
        _id: String(index),
        name: `Liste ${index}`,
        url: `https://lists.example/${index}`,
        enabled: true,
        format: "domains",
        lastSyncAt: null,
        lastSyncStatus: "ok",
        entryCount: index,
        schedule: "daily",
      })),
    }),
  );
  await open(page, "Listes de blocage");
  await expect(page.getByText("Liste 0", { exact: true })).toBeVisible();
  expect(await page.getByRole("switch").count()).toBeLessThan(30);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(900);
  await page.getByText("Liste 0", { exact: true }).hover();
  await page.mouse.wheel(0, 100_000);
  await expect(page.getByText("Liste 299", { exact: true })).toBeInViewport({ ratio: 1 });
  expect(problems).toEqual([]);
});
