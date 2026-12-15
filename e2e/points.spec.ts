// Points with texts: the route card lists the points along the route, and a
// point's card shows its text and source. Needs the local fixture:
// node scripts/e2e-data-fixture.mjs, then npm run build.
import { expect, test, type Page } from "@playwright/test";

const APP = "http://localhost:4173/saba-map/";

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

test("the route card says which points the route passes; a point's card has its text", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await page.goto(APP);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);
  await page.getByRole("button", { name: "איפה אני?" }).click(); // a position, for the distance on cards
  await page.waitForTimeout(1500);
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.386, 32.6885], zoom: 14.3 }));
  await mapIdle(page);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await page.waitForTimeout(800);
  await tapAt(page, 35.3830, 32.6895);
  await tapAt(page, 35.3920, 32.6870);
  await expect(page.getByRole("heading", { name: "המסלול שתכננת" })).toBeVisible({ timeout: 90_000 });

  const along = page.locator(".along");
  await expect(along.getByText("בדרך תעברו ליד:")).toBeVisible({ timeout: 15_000 });
  const items = along.locator("li");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("עין הבדיקה (מעיין) · אחרי");
  await expect(items.nth(0)).toContainText("לאורך המסלול");
  await expect(items.nth(1)).toContainText("תצפית הבדיקה (תצפית)");
  await expect(along).not.toContainText("חורבה רחוקה");
  await page.screenshot({ path: "e2e/screenshots/96-along.png" });

  // A point's card (as a tap on its icon opens it).
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("saba-poi-click",
    { detail: { kind: "viewpoint", name: "תצפית הבדיקה", i: 1, lon: 35.3919, lat: 32.6871 } })));
  await expect(page.getByRole("heading", { name: "תצפית הבדיקה" })).toBeVisible();
  await expect(page.getByText("תצפית על עמק יזרעאל והגלבוע.")).toBeVisible();
  await expect(page.getByText("מתוך ויקיפדיה העברית (CC BY-SA).")).toBeVisible();
  await expect(page.getByText(/^בקו אווירי: /)).toBeVisible();
  await expect(page.getByRole("button", { name: "תכנן מסלול לכאן מהמקום שלי" })).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/97-poi-card.png" });
});
