// Ready hikes: a list of the hikes nearest Grandpa, each opening as a route
// card. Needs the local fixture: node scripts/e2e-data-fixture.mjs, then npm run build.
import { expect, test, type Page } from "@playwright/test";

const APP = "http://localhost:4173/saba-map/";

async function mapIdle(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as any).__map;
    return !!m && m.loaded() && m.areTilesLoaded();
  }, null, { timeout: 120_000 });
}

test("ready hikes near me: the list, then a hike's card", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await page.goto(APP);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);
  await page.getByRole("button", { name: "איפה אני?" }).click(); // Grandpa is near Mount Tabor
  await page.waitForTimeout(1500);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "טיולים מוכנים" }).click();
  const list = page.locator(".hike-card");
  await expect(list).toHaveCount(1); // the Negev hike is too far
  await expect(list.first()).toContainText("שביל הבדיקה לתבור");
  await expect(list.first()).toContainText("1.2 ק״מ לאורך המסלול");
  await expect(list.first()).toContainText("בקו אווירי");
  await expect(list.first()).toContainText("מתוך הערך „שביל הבדיקה” בוויקיפדיה העברית"); // credit in the list too
  await page.screenshot({ path: "e2e/screenshots/98-hikes.png" });
  await list.first().getByRole("button", { name: "הראה במפה" }).click();
  await expect(page.getByRole("heading", { name: "שביל הבדיקה לתבור" })).toBeVisible();
  await expect(page.getByText("שביל קצר במעלה ההר, עם תצפית לעמק.")).toBeVisible();
  await expect(page.getByText(/מתוך הערך „שביל הבדיקה” בוויקיפדיה העברית/)).toBeVisible();
  await expect(page.getByRole("button", { name: "צא לדרך" })).toBeVisible();
  // Grandpa is near the hike's far end: the hike starts there, marked.
  await expect(page.getByText(/^ההתחלה מסומנת בעיגול: .* ממך בקו אווירי\.$/)).toBeVisible();
  const first = await page.evaluate(() => (window as any).__map.getSource("route").serialize().data.features[0].geometry.coordinates[0]);
  expect(first).toEqual([35.392, 32.687]);
  expect(await page.evaluate(() => (window as any).__map.getSource("measure").serialize().data.features.length)).toBe(1);
  expect(await page.evaluate(() => (window as any).__map.getSource("route").serialize().data.features.length)).toBe(1);
});
