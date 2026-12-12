// Stage 2 acceptance (CLAUDE.md 10, 11): import a GPX route, then a simulated
// walk (?debug=1): progress, the "off route" alert and the arrival.
import { expect, test } from "@playwright/test";

const APP = "http://localhost:4173/saba-map/?debug=1";

const GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
<trk><name>מסלול ניסיון בתבור</name><trkseg>
<trkpt lat="32.6800" lon="35.3800"><ele>150</ele></trkpt>
<trkpt lat="32.6830" lon="35.3830"><ele>220</ele></trkpt>
<trkpt lat="32.6850" lon="35.3870"><ele>300</ele></trkpt>
<trkpt lat="32.6870" lon="35.3900"><ele>420</ele></trkpt>
<trkpt lat="32.6900" lon="35.3950"><ele>440</ele></trkpt>
</trkseg></trk></gpx>`;

test("GPX import and simulated walk", async ({ page }) => {
  await page.goto(APP);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });

  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await expect(page.getByText("עוד אין כאן מסלולים שמורים.")).toBeVisible();
  await page.getByRole("button", { name: "סגור" }).click();

  // Family settings: import the GPX file.
  await page.getByRole("button", { name: "עזרה" }).click();
  await page.getByRole("button", { name: "הגדרות למשפחה" }).click();
  await page.getByRole("button", { name: "כן, להמשיך" }).click();
  await page.locator("#gpx-input").setInputFiles({ name: "tabor.gpx", mimeType: "application/gpx+xml", buffer: Buffer.from(GPX) });
  await expect(page.getByText(/✓ המסלול "מסלול ניסיון בתבור" נשמר/)).toBeVisible();
  await page.getByRole("dialog", { name: "הגדרות למשפחה" }).getByRole("button", { name: "סגור" }).click();
  await page.getByRole("dialog", { name: "עזרה" }).getByRole("button", { name: "סגור" }).click();

  // Route card: length along the route, climb, estimated time.
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await expect(page.getByText(/אורך המסלול: [\d.]+ ק״מ/)).toBeVisible();
  await expect(page.getByText("סך העלייה: 290 מטר")).toBeVisible();
  await expect(page.getByText(/זמן משוער: בערך/)).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/30-route-card.png" });
  await page.getByRole("button", { name: "צא לדרך" }).click();

  await expect(page.locator(".nav-panel")).toBeVisible();
  await expect(page.getByRole("button", { name: "סיים" })).toBeVisible();
  await page.getByRole("button", { name: "הליכה מדומה" }).click();
  await expect(page.getByText(/הלכת \d+ מטר|הלכת [\d.]+ ק״מ/)).toBeVisible();
  await expect(page.getByText("יצאת מהמסלול")).toBeVisible({ timeout: 60_000 });
  await page.screenshot({ path: "e2e/screenshots/31-off-route.png" });
  await expect(page.getByText("יצאת מהמסלול")).toBeHidden({ timeout: 60_000 });
  await expect(page.getByText("הגעת לסוף המסלול")).toBeVisible({ timeout: 90_000 });
  await page.screenshot({ path: "e2e/screenshots/32-arrived.png" });
  await page.getByRole("button", { name: "סיים" }).click();
  await expect(page.getByRole("button", { name: "איפה אני?" })).toBeVisible();
});
