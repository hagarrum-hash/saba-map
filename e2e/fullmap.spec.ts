// The route full screen after planning (only the map, a narrow bar) and
// navigation in a narrow bar at the bottom. The emergency button stays.
import { expect, test, type Page } from "@playwright/test";

const APP = "http://localhost:4173/saba-map/";
const L = "sabamap://open?p=32.68661,35.38995&p=32.70000,35.38056";

async function mapIdle(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as any).__map;
    return !!m && m.loaded() && m.areTilesLoaded();
  }, null, { timeout: 120_000 });
}

async function tapAt(page: Page, lon: number, lat: number) {
  const p = await page.evaluate(([lon, lat]) => (window as any).__map.project([lon, lat]), [lon, lat]);
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + p.x, box.y + p.y);
}

/** Install, go to Mount Tabor and plan a route by two taps: the card is shown. */
async function planAtTabor(page: Page) {
  await page.goto(APP);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.386, 32.6885], zoom: 14.3 }));
  await mapIdle(page);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await page.waitForTimeout(800);
  await tapAt(page, 35.3830, 32.6895);
  await tapAt(page, 35.3920, 32.6870);
  await expect(page.getByRole("heading", { name: "המסלול שתכננת" })).toBeVisible({ timeout: 90_000 });
}

const routeFeatures = (page: Page) =>
  page.evaluate(() => (window as any).__map.getSource("route").serialize().data.features.length);

test("full screen: only the map, a narrow bar, back to the card or the menu", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await planAtTabor(page);

  await page.getByRole("button", { name: "הצג במסך מלא" }).click();
  await expect(page.locator(".sheet")).toHaveCount(0);
  for (const sel of [".zoom", ".main-buttons", ".legend-strip"]) await expect(page.locator(sel)).toBeHidden();
  await expect(page.getByRole("button", { name: "חירום" })).toBeVisible();
  const bar = page.locator(".full-bar");
  for (const name of ["צא לדרך", "חזרה", "תפריט"]) await expect(bar.getByRole("button", { name })).toBeVisible();
  const vh = page.viewportSize()!.height;
  expect((await page.locator("#map").boundingBox())!.height).toBeGreaterThan(vh * 0.6);
  expect(await routeFeatures(page)).toBe(1);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "e2e/screenshots/90-full-map.png" });

  await bar.getByRole("button", { name: "חזרה" }).click();
  await expect(page.getByRole("heading", { name: "המסלול שתכננת" })).toBeVisible();
  await expect(page.locator(".full-bar")).toHaveCount(0);

  await page.getByRole("button", { name: "הצג במסך מלא" }).click();
  await page.locator(".full-bar").getByRole("button", { name: "תפריט" }).click();
  await expect(page.locator(".main-buttons")).toBeVisible();
  await expect(page.locator(".zoom")).toBeVisible();
  await expect(page.locator(".full-bar")).toHaveCount(0);
  expect(await routeFeatures(page)).toBe(1);

  // A route link ends full screen and shows its own card.
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.386, 32.6885], zoom: 14.3 }));
  await mapIdle(page);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await page.waitForTimeout(800);
  await tapAt(page, 35.3830, 32.6895);
  await tapAt(page, 35.3920, 32.6870);
  await page.getByRole("button", { name: "הצג במסך מלא" }).click({ timeout: 60_000 });
  await expect(page.locator(".full-bar")).toBeVisible();
  await page.evaluate((u) => { void (window as any).__openLink(u); }, L);
  await expect(page.getByRole("heading", { name: /^מסלול מ-Claude/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".full-bar")).toHaveCount(0);
});

test("navigation: a narrow bar at the bottom; \"כפתורים\" shows only zoom and where am I", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await planAtTabor(page);
  await page.getByRole("button", { name: "צא לדרך" }).click();
  const nav = page.locator(".nav-panel");
  await expect(nav).toBeVisible();
  const vh = page.viewportSize()!.height;
  expect((await nav.boundingBox())!.y).toBeGreaterThan(vh / 2);
  await expect(page.locator(".zoom")).toBeHidden();
  await expect(page.locator(".main-buttons")).toBeHidden();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "e2e/screenshots/91-nav-bottom.png" });

  await nav.getByRole("button", { name: "כפתורים" }).click();
  await expect(page.locator(".zoom")).toBeVisible();
  await expect(nav.getByRole("button", { name: "איפה אני?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "המסלולים שלי" })).toHaveCount(0);

  await nav.getByRole("button", { name: "סיים" }).click();
  for (const sel of [".main-buttons", ".zoom", ".legend-strip"]) await expect(page.locator(sel)).toBeVisible();
  await expect(page.locator(".nav-panel")).toHaveCount(0);
});
