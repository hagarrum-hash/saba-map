// Android launcher and notification icons (stage 4), rendered with Playwright.
// Run: node scripts/make-android-icons.mjs   (output is committed in native/android-res)
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const out = fileURLToPath(new URL("../native/android-res/", import.meta.url));

// Same artwork as the web icon (scripts/make-icons.mjs).
const art = `
  <path d="M64 120 L192 72 L320 120 L448 72 L448 392 L320 440 L192 392 L64 440 Z" fill="#F4F1E6"/>
  <path d="M192 72 L192 392 M320 120 L320 440" stroke="#C9C2AA" stroke-width="10"/>
  <path d="M100 380 C 170 330, 150 250, 230 230 S 330 170, 400 120" stroke="#fff" stroke-width="40" fill="none" stroke-linecap="round"/>
  <path d="M100 380 C 170 330, 150 250, 230 230 S 330 170, 400 120" stroke="#E8261C" stroke-width="22" fill="none" stroke-linecap="round"/>
  <circle cx="230" cy="230" r="34" fill="#1E6FFF" stroke="#fff" stroke-width="12"/>`;

const square = (bg, pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%">
  ${bg ? `<rect width="512" height="512" fill="${bg}"/>` : ""}
  <g transform="translate(${pad} ${pad}) scale(${(512 - 2 * pad) / 512})">${art}</g></svg>`;
const round = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%">
  <circle cx="256" cy="256" r="256" fill="#0B3D2E"/>
  <g transform="translate(70 70) scale(${372 / 512})">${art}</g></svg>`;
// Notification icons must be white on transparent: a folded map outline.
const tracking = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="100%" height="100%">
  <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>
  <path d="M9 3v15M15 6v15" stroke="#fff" stroke-width="2"/></svg>`;

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
async function render(svg, size, path, transparent = false) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px">${svg}</div></body></html>`);
  await page.screenshot({ path, omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } });
}
for (const [d, k] of Object.entries(densities)) {
  const mip = `${out}mipmap-${d}/`;
  const draw = `${out}drawable-${d}/`;
  await mkdir(mip, { recursive: true });
  await mkdir(draw, { recursive: true });
  await render(square("#0B3D2E", 24), 48 * k, `${mip}ic_launcher.png`);
  await render(round, 48 * k, `${mip}ic_launcher_round.png`, true);
  // Adaptive icon foreground: 108 dp with the art inside the 66 dp safe zone.
  await render(square(null, 100), 108 * k, `${mip}ic_launcher_foreground.png`, true);
  await render(tracking, 24 * k, `${draw}ic_tracking.png`, true);
}
await browser.close();
console.log("android icons written to", out);
