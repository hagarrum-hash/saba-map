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

async function tapAt(page: Page, lon: number, lat: number) {
  const p = await page.evaluate(([lon, lat]) => (window as any).__map.project([lon, lat]), [lon, lat]);
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + p.x, box.y + p.y);
}

async function toTabor(page: Page) {
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.386, 32.6885], zoom: 14.3 }));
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

test("a bad link and a far point are explained", async ({ page, context }) => {
  test.setTimeout(5 * 60_000);
  await install(page);
  await openLink(page, "sabamap://open?p=abc");
  await expect(page.getByText(/הקישור לא תקין/)).toBeVisible();

  // An earlier card must not stay open, looking like the answer.
  await openLink(page, L);
  await expect(page.getByRole("heading", { name: /^מסלול מ-Claude/ })).toBeVisible({ timeout: 90_000 });
  // The second point is in the sea, far from any path: say which one, mark it.
  await openLink(page, "sabamap://open?p=32.68661,35.38995&p=32.30000,34.55000");
  await expect(page.getByText(/אין שביל או דרך במפה ליד הנקודה השנייה בקישור/)).toBeVisible({ timeout: 90_000 });
  await expect(page.locator(".sheet")).toHaveCount(0);
  await expect.poll(async () => page.evaluate(() => {
    const c = (window as any).__map.getCenter();
    return Math.hypot((c.lng - 34.55) * 94, (c.lat - 32.30) * 111); // km, roughly
  }), { timeout: 10_000 }).toBeLessThan(2);
  expect(await page.evaluate(() => (window as any).__map.getSource("measure").serialize().data.features.length)).toBe(1);

  // One point, and Grandpa himself is far from any path: he taps the start.
  await context.setGeolocation({ latitude: 32.30, longitude: 34.55, accuracy: 10 });
  await page.getByRole("button", { name: "איפה אני?" }).click();
  await openLink(page, "sabamap://open?p=32.70000,35.38056");
  await expect(page.getByText(/המקום שלך רחוק מכל שביל או דרך במפה/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/מסלול אל עין דבורה: לחצו על המקום שממנו יוצאים/)).toBeVisible();
});

test("a link cancels a half-done planning on the map", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await install(page);
  await toTabor(page);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await expect(page.locator(".plan-banner")).toBeVisible();
  await openLink(page, L);
  const heading = page.getByRole("heading", { name: /^מסלול מ-Claude: אל עין דבורה/ });
  await expect(heading).toBeVisible({ timeout: 90_000 });
  await expect(page.locator(".plan-banner")).toHaveCount(0);
  // Two stray taps must not replace Claude's route with a new one.
  await tapAt(page, 35.3830, 32.6895);
  await tapAt(page, 35.3920, 32.6870);
  await page.waitForTimeout(3000);
  await expect(heading).toBeVisible();
});

test("navigation started while a link is being planned is left alone", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  // Planning this link's route takes 20 s, as on a slow phone (its first point
  // is חניית הר תבור); routes planned by tapping are not slowed.
  await page.addInitScript(() => {
    const Real = window.Worker;
    (window as any).Worker = class extends Real {
      postMessage(m: any, ...rest: any[]) {
        if (m?.type === "route" && m.points?.[0]?.[0] === 35.38995) {
          setTimeout(() => super.postMessage(m, ...rest), 20_000);
          return;
        }
        super.postMessage(m, ...rest);
      }
    };
  });
  await install(page);
  await toTabor(page);
  // A saved route to walk.
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await page.waitForTimeout(800);
  await tapAt(page, 35.3830, 32.6895);
  await tapAt(page, 35.3920, 32.6870);
  await page.getByRole("button", { name: "שמור במסלולים שלי" }).click({ timeout: 90_000 });
  await expect(page.getByText("✓ נשמר")).toBeVisible();
  await page.locator(".sheet").getByRole("button", { name: "סגור" }).click();

  await openLink(page, L);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "צא לדרך" }).first().click();
  await expect(page.locator(".nav-panel")).toBeVisible();
  await expect(page.getByText(/לא יוחלף באמצע ניווט/)).toBeVisible({ timeout: 40_000 });
  await expect(page.locator(".nav-panel")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^מסלול מ-Claude/ })).toHaveCount(0);
  await page.getByRole("button", { name: "סיים" }).click();
});

test("when the trail network cannot load, Grandpa is told", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  // The route planner's worker fails to start, as on a phone short of memory.
  await page.addInitScript(() => {
    const Real = window.Worker;
    (window as any).Worker = class extends Real {
      constructor(url: string | URL, opts?: WorkerOptions) {
        const broken = URL.createObjectURL(new Blob(["throw new Error('test: no planner')"], { type: "text/javascript" }));
        super(String(url).includes("router.worker") ? broken : url, opts);
      }
    };
  });
  await install(page);
  await openLink(page, L);
  await expect(page.getByText(/לא הצלחתי לטעון את מפת השבילים/)).toBeVisible({ timeout: 60_000 });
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
