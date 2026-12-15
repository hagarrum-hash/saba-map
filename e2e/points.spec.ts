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
  // A name in the list opens its text right there: the route card stays.
  await items.nth(1).locator("summary").click();
  await expect(items.nth(1).getByText("תצפית על עמק יזרעאל והגלבוע.")).toBeVisible();
  await expect(items.nth(1).getByText(/מתוך הערך „תצפית הבדיקה \(ערך\)” בוויקיפדיה העברית/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "המסלול שתכננת" })).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/96-along.png" });

  // A point's card (as a tap on its icon opens it).
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("saba-poi-click",
    { detail: { kind: "viewpoint", name: "תצפית הבדיקה", i: 1, lon: 35.3919, lat: 32.6871 } })));
  await expect(page.getByRole("heading", { name: "תצפית הבדיקה" })).toBeVisible();
  await expect(page.getByText("תצפית על עמק יזרעאל והגלבוע.")).toBeVisible();
  await expect(page.getByText(/מתוך הערך „תצפית הבדיקה \(ערך\)” בוויקיפדיה העברית \(he\.wikipedia\.org\), בקיצור\. רישיון CC BY-SA 4\.0\./)).toBeVisible();
  await expect(page.getByText(/^בקו אווירי: /)).toBeVisible();
  await expect(page.getByRole("button", { name: "תכנן מסלול לכאן מהמקום שלי" })).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/97-poi-card.png" });
});

test("a tap on a point while a route card is open does not erase the route", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await page.goto(APP);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.386, 32.6885], zoom: 14.3 }));
  await mapIdle(page);
  // A family point near the route's start.
  await page.getByRole("button", { name: "עזרה" }).click();
  await page.getByRole("button", { name: "הגדרות למשפחה" }).click();
  await page.getByRole("button", { name: "כן, להמשיך" }).click();
  await page.getByRole("button", { name: "הוסף נקודה בלחיצה על המפה" }).click();
  await page.waitForTimeout(800);
  await tapAt(page, 35.3870, 32.6884);
  await page.locator(".prompt-input").fill("ספסל הבדיקה");
  await page.getByRole("button", { name: "שמור את הנקודה" }).click();
  await expect(page.getByText('✓ הנקודה "ספסל הבדיקה" נשמרה')).toBeVisible();
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.386, 32.6885], zoom: 14.3 }));
  await mapIdle(page);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await page.waitForTimeout(800);
  await tapAt(page, 35.3830, 32.6895);
  await tapAt(page, 35.3920, 32.6870);
  await expect(page.getByRole("heading", { name: "המסלול שתכננת" })).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(1500);
  await page.waitForFunction(() => (window as any).__map.queryRenderedFeatures({ layers: ["my-points"] }).length === 1, null, { timeout: 15_000 });
  const star = await page.evaluate(() => {
    const m = (window as any).__map;
    return m.project(m.queryRenderedFeatures({ layers: ["my-points"] })[0].geometry.coordinates);
  });
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + star.x, box.y + star.y);
  await expect(page.getByText(/כרטיס המסלול פתוח/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "המסלול שתכננת" })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__map.getSource("route").serialize().data.features.length)).toBe(1);
});
