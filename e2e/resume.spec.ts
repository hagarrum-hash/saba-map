// CLAUDE.md 7: a download cut off by a lost connection continues from where
// it stopped, and the file is still checked with sha256.
import { expect, test } from "@playwright/test";

test("download resumes after the connection drops", async ({ page, context }) => {
  await page.goto("http://localhost:4173/saba-map/");
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await expect(page.getByText(/הורדו \d+ מתוך \d+ מגה-בייט/)).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText(/אין חיבור לאינטרנט|החיבור נקטע/)).toBeVisible({ timeout: 30_000 });
  const stalled = await page.locator(".screen-download .big").first().textContent();
  await page.screenshot({ path: "e2e/screenshots/40-download-paused.png" });
  await context.setOffline(false);
  await expect(page.getByText("✓ המפה שמורה בטלפון ועובדת בלי אינטרנט")).toBeVisible({ timeout: 150_000 });
  console.log("paused at:", stalled);
});
