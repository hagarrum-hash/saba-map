import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

const APP = "http://localhost:4173/saba-map/";
const SHOTS = "e2e/screenshots";
mkdirSync(SHOTS, { recursive: true });

async function shot(page: Page, name: string) {
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function mapIdle(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as unknown as { __map?: { loaded(): boolean; areTilesLoaded(): boolean } }).__map;
    return !!m && m.loaded() && m.areTilesLoaded();
  }, null, { timeout: 120_000 });
}

/** First run: disclaimer, download the map into OPFS, open the map. */
async function install(page: Page) {
  await page.goto(APP);
  await expect(page.getByRole("heading", { name: "לפני שיוצאים לדרך" })).toBeVisible();
  await shot(page, "01-first-run");
  await page.getByRole("button", { name: "הבנתי" }).click();
  await expect(page.getByRole("heading", { name: "הורדת המפה לטלפון" })).toBeVisible();
  await shot(page, "02-download");
  await page.getByRole("button", { name: /הורד את המפה \(\d+ מגה-בייט\)/ }).click();
  await expect(page.getByText("✓ המפה שמורה בטלפון ועובדת בלי אינטרנט")).toBeVisible({ timeout: 150_000 });
  await shot(page, "03-downloaded");
  await page.getByRole("button", { name: "פתח את המפה" }).click();
  await mapIdle(page);
}

test("install, map in Hebrew, then works offline", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await install(page);
  // Main screen: four buttons, emergency, north arrow, scale bar, legend.
  for (const name of ["איפה אני?", "כמה רחוק?", "המסלולים שלי", "עזרה", "חירום", "קרוב", "רחוק", "מקרא מלא"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await expect(page.locator(".scale-label")).toHaveText(/\d+ (מטר|ק״מ)/);
  // Zoom to Afula / the Jezreel Valley to see Hebrew place names.
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.29, 32.61], zoom: 12 }));
  await mapIdle(page);
  await shot(page, "04-map-jezreel-z12");
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.39, 32.687], zoom: 15 }));
  await mapIdle(page);
  await shot(page, "05-map-tabor-z15");

  // Offline: the app shell comes from the service worker, the map from OPFS.
  // The badge turns to "works offline" only when the app itself is cached.
  await expect(page.locator(".offline-badge")).toHaveText("✓ עובד בלי אינטרנט", { timeout: 180_000 });
  await context.setOffline(true);
  await page.reload();
  await mapIdle(page);
  await expect(page.getByRole("button", { name: "חירום" })).toBeVisible();
  await expect(page.locator(".offline-badge")).toHaveText("✓ עובד בלי אינטרנט");
  await shot(page, "06-offline-reload");
  await context.setOffline(false);
  expect(errors).toEqual([]);
});

test("scale bar matches the map at several zooms and latitudes", async ({ page }) => {
  await install(page);
  for (const [lon, lat] of [[34.95, 29.56], [35.29, 32.61], [35.77, 33.30]]) {
    for (const z of [9, 12, 14, 16]) {
      await page.evaluate(([lon, lat, z]) => (window as any).__map.jumpTo({ center: [lon, lat], zoom: z }), [lon, lat, z]);
      await page.waitForTimeout(150);
      const r = await page.evaluate(() => {
        const host = document.querySelector(".scale") as HTMLElement;
        const meters = Number(host.dataset.meters);
        const px = Number(host.dataset.px);
        const m = (window as any).__map;
        const c = m.getContainer();
        const y = c.clientHeight / 2, x0 = c.clientWidth / 2 - px / 2;
        const a = m.unproject([x0, y]), b = m.unproject([x0 + px, y]);
        // Independent haversine (earth radius 6371008.8 m).
        const R = 6371008.8, d2r = Math.PI / 180;
        const h = Math.sin(((b.lat - a.lat) * d2r) / 2) ** 2 +
          Math.cos(a.lat * d2r) * Math.cos(b.lat * d2r) * Math.sin(((b.lng - a.lng) * d2r) / 2) ** 2;
        return { meters, measured: 2 * R * Math.asin(Math.sqrt(h)) };
      });
      // The bar is rounded to whole pixels: allow 1.5%.
      expect(Math.abs(r.measured - r.meters) / r.meters, `${lat},${z}`).toBeLessThan(0.015);
    }
  }
});

test("emergency screen: calls, coordinates and SMS", async ({ page }) => {
  await install(page);
  // The emergency contact is set in family settings, only on the phone.
  await page.getByRole("button", { name: "עזרה" }).click();
  await shot(page, "07-help");
  await page.getByRole("button", { name: "הגדרות למשפחה" }).click();
  await page.getByRole("button", { name: "כן, להמשיך" }).click();
  await page.locator("#contact-name").fill("בן משפחה");
  await page.locator("#contact-phone").fill("050-0000000");
  await shot(page, "08-family-settings");
  await page.getByRole("button", { name: "שמור", exact: true }).click();
  await expect(page.getByText("✓ נשמר")).toBeVisible();
  await page.getByRole("dialog", { name: "הגדרות למשפחה" }).getByRole("button", { name: "סגור" }).click();
  await page.getByRole("dialog", { name: "עזרה" }).getByRole("button", { name: "סגור" }).click();

  await page.getByRole("button", { name: "חירום" }).click();
  await expect(page.locator('a[href="tel:100"]')).toBeVisible();
  await expect(page.locator('a[href="tel:101"]')).toBeVisible();
  await expect(page.getByText("32.68700, 35.39000")).toBeVisible();
  await expect(page.getByText("236859 / 732518")).toBeVisible();
  const sms = await page.locator("a.btn-sms").getAttribute("href");
  expect(sms).toMatch(/^sms:0500000000\?body=/);
  const body = decodeURIComponent(sms!.split("?body=")[1]);
  expect(body).toContain("אני צריך עזרה. המיקום שלי: 32.68700, 35.39000 (רשת ישראל: 236859 / 732518)");
  await shot(page, "09-emergency");
});

test("where am I, how far, legend", async ({ page }) => {
  await install(page);
  await page.getByRole("button", { name: "איפה אני?" }).click();
  await expect(page.locator(".me")).toBeVisible();
  await mapIdle(page);
  await shot(page, "10-where-am-i");
  await page.getByRole("button", { name: "כמה רחוק?" }).click();
  await expect(page.getByText("לחצו על נקודה במפה")).toBeVisible();
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.2);
  await expect(page.getByText(/בקו אווירי: .* (מטר|ק״מ), לכיוון (צפון|דרום|מזרח|מערב)/)).toBeVisible();
  await shot(page, "11-how-far");
  await page.getByRole("button", { name: "סגור" }).click();
  await page.getByRole("button", { name: "מקרא מלא" }).click();
  await expect(page.getByText("בשטח תראו פס בצבע הזה", { exact: false })).toBeVisible();
  await shot(page, "12-legend");
});
