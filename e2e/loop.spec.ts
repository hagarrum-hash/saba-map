// More points in a planned route: "הוסף עוד נקודה" on the card, then taps
// that extend the route, "בטל נקודה אחרונה", and "חזור להתחלה" for a loop.
import { expect, test, type Page } from "@playwright/test";

const APP = "http://localhost:4173/saba-map/";
const L = "sabamap://open?p=32.68661,35.38995&p=32.70000,35.38056";

async function mapIdle(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as any).__map;
    return !!m && m.loaded() && m.areTilesLoaded();
  }, null, { timeout: 120_000 });
}

async function install(page: Page) {
  await page.goto(APP);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);
}

async function jump(page: Page, center: [number, number], zoom: number) {
  await page.evaluate(([c, z]) => (window as any).__map.jumpTo({ center: c, zoom: z }), [center, zoom] as const);
  await mapIdle(page);
}

async function tapAt(page: Page, lon: number, lat: number) {
  const p = await page.evaluate(([lon, lat]) => (window as any).__map.project([lon, lat]), [lon, lat]);
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + p.x, box.y + p.y);
}

async function openLink(page: Page, url: string) {
  await page.evaluate((u) => { void (window as any).__openLink(u); }, url);
}

/** "אורך: 960 מטר ..." or "אורך: 2.4 ק״מ ..." in metres. */
const metres = (t: string | null) => {
  const m = /([\d.]+) (ק״מ|מטר)/.exec(t ?? "")!;
  return Number(m[1]) * (m[2] === "ק״מ" ? 1000 : 1);
};

test("a loop: two taps, one more point, back to the start", async ({ page }) => {
  test.setTimeout(6 * 60_000);
  await install(page);
  const tabor: [number, number] = [35.386, 32.6885];
  await jump(page, tabor, 14.3);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await page.waitForTimeout(800);
  await tapAt(page, 35.3830, 32.6895);
  await tapAt(page, 35.3920, 32.6870);
  const card = page.getByText(/אורך: [\d.]+ (ק״מ|מטר) לאורך המסלול/);
  await expect(card).toBeVisible({ timeout: 90_000 });
  const l1 = await card.textContent();

  await page.getByRole("button", { name: "הוסף עוד נקודה" }).click();
  const banner = page.locator(".add-banner");
  await expect(banner).toContainText("לחצו על הנקודה הבאה");
  const soFar = banner.getByText(/עד עכשיו: .* לאורך המסלול/);
  await expect(soFar).toBeVisible();
  await expect(page.getByRole("button", { name: "בטל נקודה אחרונה" })).toHaveCount(0);
  const before = await soFar.textContent();

  // A tap far from any path is explained and not added.
  await jump(page, [34.55, 32.30], 13);
  await tapAt(page, 34.55, 32.30);
  await expect(banner.getByText(/רחוקה מכל שביל או דרך במפה/)).toBeVisible({ timeout: 60_000 });
  await jump(page, tabor, 14.3);
  await expect(banner.getByText(/עד עכשיו: .* לאורך המסלול/)).toHaveText(before!);

  // One more point, undo it, add it again.
  await tapAt(page, 35.3870, 32.6850);
  await expect(page.getByRole("button", { name: "בטל נקודה אחרונה" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "בטל נקודה אחרונה" }).click();
  await expect(banner.getByText(/עד עכשיו: .* לאורך המסלול/)).toHaveText(before!);
  await expect(page.getByRole("button", { name: "בטל נקודה אחרונה" })).toHaveCount(0);
  await tapAt(page, 35.3870, 32.6850);
  await expect(page.getByRole("button", { name: "בטל נקודה אחרונה" })).toBeVisible({ timeout: 60_000 });
  // The bar stays small: most of the screen is still map to tap on.
  const bar = (await banner.boundingBox())!, map = (await page.locator("#map").boundingBox())!;
  expect(map.height).toBeGreaterThan(bar.height * 1.5);
  await page.screenshot({ path: "e2e/screenshots/81-add-points.png" });

  await page.getByRole("button", { name: "חזור להתחלה" }).click();
  await expect(page.getByRole("heading", { name: "מסלול מעגלי" })).toBeVisible({ timeout: 60_000 });
  expect(metres(await card.textContent())).toBeGreaterThan(metres(l1));
  await expect(page.getByRole("button", { name: "הלוך וחזור באותה דרך" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "הוסף עוד נקודה" })).toHaveCount(0);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "e2e/screenshots/80-loop.png" });

  await page.getByRole("button", { name: "צא לדרך" }).click();
  await expect(page.locator(".nav-panel")).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(page.getByText(/הגעת לסוף המסלול/)).toHaveCount(0);
  await page.getByRole("button", { name: "סיים" }).click();
});

test("max points and a link end add mode", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await install(page);
  // Eight points in a small ring on Mount Tabor: no "הוסף עוד נקודה".
  const ring = [[32.6885, 35.3890], [32.6879, 35.3904], [32.6865, 35.3910], [32.6851, 35.3904],
    [32.6845, 35.3890], [32.6851, 35.3876], [32.6865, 35.3870], [32.6879, 35.3876]];
  await openLink(page, "sabamap://open?" + ring.map(([la, lo]) => `p=${la},${lo}`).join("&"));
  await expect(page.getByRole("heading", { name: /^מסלול מ-Claude/ })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole("button", { name: "הוסף עוד נקודה" })).toHaveCount(0);

  await openLink(page, L);
  await expect(page.getByRole("heading", { name: /^מסלול מ-Claude: אל עין דבורה/ })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "הוסף עוד נקודה" }).click();
  await expect(page.locator(".add-banner")).toBeVisible();
  await page.waitForTimeout(6000); // past the 5 s window for the same link
  await openLink(page, L);
  await expect(page.getByRole("heading", { name: /^מסלול מ-Claude: אל עין דבורה/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".add-banner")).toHaveCount(0);
});
