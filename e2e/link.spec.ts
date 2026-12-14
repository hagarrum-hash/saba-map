// A route link from Grandpa's Claude app (sabamap://open?...) opens the route
// in the app, planned by the app's own router. On Android the link arrives
// through @capacitor/app; here the same handler is called through __openLink.
import { expect, test, type Page } from "@playwright/test";

const APP = "http://localhost:4173/saba-map/";
// From חניית הר תבור to עין דבורה.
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

/** Like tapping the link on the phone: not awaited, the app plans in the background. */
async function openLink(page: Page, url: string) {
  await page.evaluate((u) => { void (window as any).__openLink(u); }, url);
}

test("a link from Claude shows the route; never during navigation", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await install(page);

  // A screen is open when the link arrives: the route must not hide behind it.
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await expect(page.locator(".screen")).toBeVisible();
  await openLink(page, L + "&back=1&km=0.5");
  await expect(page.getByRole("heading", { name: /^מסלול מ-Claude: אל עין דבורה ובחזרה/ })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(/דרך: חניית הר תבור ← עין דבורה/)).toBeVisible();
  await expect(page.getByText(/יותר מ-0\.5 ק״מ שביקשת/)).toBeVisible();
  await expect(page.getByText(/אורך: [\d.]+ ק״מ לאורך המסלול/)).toBeVisible();
  await expect(page.getByRole("button", { name: "הלוך וחזור באותה דרך" })).toHaveCount(0);
  await expect(page.locator(".screen")).toHaveCount(0);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "e2e/screenshots/70-link-route.png" });

  await page.getByRole("button", { name: "צא לדרך" }).click();
  await expect(page.locator(".nav-panel")).toBeVisible();
  await openLink(page, L);
  await expect(page.getByText(/לא יוחלף באמצע ניווט/)).toBeVisible();
  await expect(page.locator(".nav-panel")).toBeVisible();
  await page.getByRole("button", { name: "סיים" }).click();
});

test("a bad link and a far point are explained", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await install(page);
  await openLink(page, "sabamap://open?p=abc");
  await expect(page.getByText(/הקישור לא תקין/)).toBeVisible();

  // The second point is in the sea, far from any path.
  await openLink(page, "sabamap://open?p=32.68661,35.38995&p=32.30000,34.55000");
  await expect(page.getByText(/רחוקה מכל שביל או דרך במפה/)).toBeVisible({ timeout: 90_000 });
  await expect.poll(async () => page.evaluate(() => {
    const c = (window as any).__map.getCenter();
    return Math.hypot((c.lng - 34.55) * 94, (c.lat - 32.30) * 111); // km, roughly
  }), { timeout: 10_000 }).toBeLessThan(2);
});

test("the Claude button appears only with a project address", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await install(page);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await expect(page.locator(".screen")).toBeVisible();
  await expect(page.getByRole("link", { name: "בקש מסלול מ-Claude" })).toHaveCount(0);
  await page.locator(".screen").getByRole("button", { name: "סגור" }).click();

  const openFamily = async () => {
    await page.getByRole("button", { name: "עזרה" }).click();
    await page.getByRole("button", { name: "הגדרות למשפחה" }).click();
    await page.getByRole("button", { name: "כן, להמשיך" }).click();
  };
  const closeFamily = async () => {
    await page.getByRole("dialog", { name: "הגדרות למשפחה" }).getByRole("button", { name: "סגור" }).click();
    await page.getByRole("dialog", { name: "עזרה" }).getByRole("button", { name: "סגור" }).click();
  };
  await openFamily();
  await page.locator("#claude-project").fill("http://example.com");
  await page.getByRole("button", { name: "שמור", exact: true }).click();
  await expect(page.getByText(/צריכה להתחיל ב-https:\/\/claude.ai\//)).toBeVisible();
  await page.locator("#claude-project").fill("https://claude.ai/project/test-123");
  await page.getByRole("button", { name: "שמור", exact: true }).click();
  await expect(page.getByText("✓ נשמר")).toBeVisible();
  await closeFamily();

  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  const ask = page.getByRole("link", { name: "בקש מסלול מ-Claude" });
  await expect(ask).toHaveAttribute("href", "https://claude.ai/project/test-123");
  await expect(ask).toHaveAttribute("target", "_blank");
  await expect(page.getByText(/נפתח Claude/)).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/71-ask-claude.png" });
});

test("one point and no position: Grandpa taps the start", async ({ page, context }) => {
  test.setTimeout(5 * 60_000);
  await context.clearPermissions();
  await install(page);
  await openLink(page, "sabamap://open?p=32.70000,35.38056");
  await expect(page.getByText(/מסלול אל עין דבורה: לחצו על המקום שממנו יוצאים/)).toBeVisible({ timeout: 20_000 });
});
