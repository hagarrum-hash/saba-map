// Smoke test of the published site (run with LIVE=1). Uses the real data
// built by GitHub Actions: basemap, trails and points of interest.
import { expect, test, type Page } from "@playwright/test";

const LIVE = "https://hagarrum-hash.github.io/saba-map/";

async function mapIdle(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as any).__map;
    return !!m && m.loaded() && m.areTilesLoaded();
  }, null, { timeout: 120_000 });
}

test("published site: install, trails, points, offline", async ({ page, context }) => {
  test.skip(!process.env.LIVE, "set LIVE=1");
  test.setTimeout(20 * 60_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(LIVE);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה \(\d+ מגה-בייט\)/ }).click();
  await expect(page.getByText("✓ המפה שמורה בטלפון ועובדת בלי אינטרנט")).toBeVisible({ timeout: 600_000 });
  await page.getByRole("button", { name: "פתח את המפה" }).click();
  await mapIdle(page);

  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.392, 32.688], zoom: 15 }));
  await mapIdle(page);
  const counts = await page.evaluate(() => {
    const m = (window as any).__map;
    const n = (layers: string[]) => m.queryRenderedFeatures({ layers }).length;
    return { trails: n(["trail-lane-1", "trail-int-blue"]), labels: n(["trail-labels"]), pois: n(["pois"]) };
  });
  console.log("rendered at Mount Tabor:", JSON.stringify(counts));
  expect(counts.trails).toBeGreaterThan(0);
  expect(counts.pois).toBeGreaterThan(0);
  await page.screenshot({ path: "e2e/screenshots/50-live-tabor.png" });

  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.36, 32.62], zoom: 13.5 }));
  await mapIdle(page);
  await page.screenshot({ path: "e2e/screenshots/51-live-moreh.png" });

  // The badge turns to "works offline" only when the app itself is cached.
  await expect(page.locator(".offline-badge")).toHaveText("✓ עובד בלי אינטרנט", { timeout: 180_000 });
  await context.setOffline(true);
  await page.reload();
  await mapIdle(page);
  await expect(page.locator(".offline-badge")).toHaveText("✓ עובד בלי אינטרנט");
  await page.screenshot({ path: "e2e/screenshots/52-live-offline.png" });

  // Route planning, still offline, on the real network.
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.386, 32.6885], zoom: 14.3 }));
  await mapIdle(page);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await page.waitForTimeout(800);
  const tap = async (lon: number, lat: number) => {
    const p = await page.evaluate(([lon, lat]) => (window as any).__map.project([lon, lat]), [lon, lat]);
    const box = (await page.locator("#map").boundingBox())!;
    await page.mouse.click(box.x + p.x, box.y + p.y);
  };
  await tap(35.3830, 32.6895);
  await tap(35.3920, 32.6870);
  await expect(page.getByText(/אורך: [\d.]+ (ק״מ|מטר) לאורך המסלול/)).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "e2e/screenshots/53-live-planned.png" });
  expect(errors).toEqual([]);
});
