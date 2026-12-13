// Point-to-point route planning on the real walking network (offline).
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

test("plan a route by tapping start and end, then go", async ({ page, context }) => {
  await page.goto(APP);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.386, 32.6885], zoom: 14.3 }));
  await mapIdle(page);

  // Works without internet.
  await context.setOffline(true);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await expect(page.getByText("לחצו על המקום שממנו יוצאים")).toBeVisible();
  await page.waitForTimeout(800); // the map grows when the bottom buttons hide
  await tapAt(page, 35.3830, 32.6895);
  await expect(page.getByText("עכשיו לחצו על המקום שאליו רוצים להגיע")).toBeVisible();
  await tapAt(page, 35.3920, 32.6870);
  await expect(page.getByText(/אורך: [\d.]+ (ק״מ|מטר) לאורך המסלול/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/זמן משוער: בערך/)).toBeVisible();
  // Climb from the elevation data, the time includes it, and the graph is there.
  await expect(page.getByText(/עלייה מצטברת: \d+ מטר\. ירידה מצטברת: \d+ מטר/)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".profile-svg")).toBeVisible();
  const climbText = await page.getByText(/עלייה מצטברת/).textContent();
  const up = Number(/עלייה מצטברת: (\d+)/.exec(climbText!)![1]);
  expect(up).toBeGreaterThan(30); // uphill, towards the top of Tabor
  await page.locator(".profile-svg").click({ position: { x: 200, y: 60 } });
  await expect(page.getByText(/גובה -?\d+ מטר, אחרי/)).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: "e2e/screenshots/60-planned-route.png" });

  // Out and back doubles the length.
  const one = await page.getByText(/אורך: /).textContent();
  await page.getByRole("button", { name: "הלוך וחזור באותה דרך" }).click();
  await expect(page.getByText(/\(הלוך וחזור\)/)).toBeVisible();
  const two = await page.getByText(/אורך: /).textContent();
  expect(one).not.toEqual(two);

  await page.getByRole("button", { name: "שמור במסלולים שלי" }).click();
  await expect(page.getByText("✓ נשמר")).toBeVisible();
  await page.getByRole("button", { name: "צא לדרך" }).click();
  await expect(page.locator(".nav-panel")).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/61-plan-navigate.png" });
  await page.getByRole("button", { name: "סיים" }).click();
  await context.setOffline(false);
});

test("a point far from any path is explained", async ({ page }) => {
  await page.goto(APP);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);
  // The Mediterranean, far from any path.
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [34.55, 32.30], zoom: 12 }));
  await mapIdle(page);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await page.waitForTimeout(800);
  await tapAt(page, 34.55, 32.30);
  await tapAt(page, 34.56, 32.31);
  await expect(page.getByText(/רחוקה מכל שביל או דרך במפה/)).toBeVisible({ timeout: 60_000 });
});

test("out and back: simulated walk reaches the end (?debug=1)", async ({ page }) => {
  test.setTimeout(6 * 60_000);
  await page.goto(APP + "?debug=1");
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
  await page.getByRole("button", { name: "הלוך וחזור באותה דרך" }).click();
  await expect(page.getByText(/\(הלוך וחזור\)/)).toBeVisible();
  await expect(page.getByRole("button", { name: "הלוך וחזור באותה דרך" })).toHaveCount(0);
  await page.getByRole("button", { name: "צא לדרך" }).click();
  // The test browser draws without a GPU; hill shading makes every frame slow
  // enough to starve the simulated walk. This test is about navigation only.
  await page.evaluate(() => (window as any).__map.setLayoutProperty("hillshade", "visibility", "none"));
  await page.getByRole("button", { name: "הליכה מדומה" }).click();
  await expect(page.getByText("הגעת לסוף המסלול")).toBeVisible({ timeout: 240_000 });
  await page.screenshot({ path: "e2e/screenshots/62-out-and-back-arrived.png" });
});

test("search a place by name and get a route to it (free, offline)", async ({ page, context }) => {
  test.setTimeout(5 * 60_000);
  await page.goto(APP);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);
  await page.getByRole("button", { name: "איפה אני?" }).click(); // position: Mount Tabor (test config)
  await expect(page.locator(".me")).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "חפש מקום" }).click();
  await page.locator("#place-search").fill("עין חרוד");
  const first = page.locator(".place-result").first();
  await expect(first).toContainText("עין חרוד");
  await expect(first).toContainText(/ק״מ בקו אווירי/);
  await page.screenshot({ path: "e2e/screenshots/63-place-search.png" });
  await first.click();
  await expect(page.getByRole("heading", { name: /^מסלול אל עין חרוד/ })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(/אורך: [\d.]+ ק״מ לאורך המסלול/)).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "e2e/screenshots/64-route-to-place.png" });
  await context.setOffline(false);
});
