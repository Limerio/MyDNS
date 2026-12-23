import { expect, test, type Page } from "@playwright/test";
import { MyDns, PASSWORD } from "./server";

const mydns = new MyDns();
/** Under this, only the repainted glyphs of a value differ, not the position of its neighbours. */
const MAX_SHIFT = 0.005;
const API_DELAY_MS = 300;

test.beforeAll(async () => {
  await mydns.start();
  for (let i = 0; i < 60; i++) await mydns.resolve(`host${i}.example`);
  await new Promise((resolve) => setTimeout(resolve, 2500));
});
test.afterAll(() => mydns.stop());

declare global {
  interface Window {
    layoutShift: number;
  }
}

async function prepare(page: Page) {
  const login = await page.request.post(`${mydns.url}/api/v1/auth/login`, {
    data: { username: "admin", password: PASSWORD },
  });
  const { token } = await login.json();
  await page.addInitScript((value) => {
    localStorage.setItem("mydns_token", value);
    window.layoutShift = 0;
    new PerformanceObserver((list) => {
      // Shifts right after a click count too, so `hadRecentInput` is ignored.
      for (const entry of list.getEntries()) window.layoutShift += (entry as PerformanceEntry & { value: number }).value;
    }).observe({ type: "layout-shift", buffered: true });
  }, token);
  await page.route("**/api/**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, API_DELAY_MS));
    await route.continue().catch(() => {});
  });
}

const shift = (page: Page) => page.evaluate(() => window.layoutShift);

for (const [device, width, height] of [["mobile", 390, 844], ["desktop", 1440, 900]] as const) {
  test.describe(device, () => {
    test.use({ viewport: { width, height } });

    test("data arriving late moves nothing", async ({ page }) => {
      await prepare(page);
      for (const path of ["/", "/requetes", "/statistiques", "/listes", "/regles", "/appareils", "/parametres"]) {
        await page.goto(mydns.url + path);
        await page.locator("h1").waitFor();
        await page.waitForTimeout(API_DELAY_MS * 3);
        expect(await shift(page), path).toBeLessThan(MAX_SHIFT);
      }
    });

    test("changing page keeps the pagination in place", async ({ page }) => {
      await prepare(page);
      await page.goto(`${mydns.url}/requetes`);
      const next = page.getByRole("button", { name: "Suivant" });
      await expect(next).toBeEnabled();
      await next.scrollIntoViewIfNeeded();
      const before = await next.boundingBox();
      await next.click();
      expect(await next.boundingBox()).toEqual(before);
      await expect(page.getByText("Page 2 / 2")).toBeVisible();
      await expect(next).toBeDisabled();
      expect(await next.boundingBox()).toEqual(before);
    });
  });
}
