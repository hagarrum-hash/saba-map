// Renders the app icons (PNG) from an SVG with Playwright's Chromium.
// Run: node scripts/make-icons.mjs   (output is committed in public/icons)
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const out = fileURLToPath(new URL("../public/icons/", import.meta.url));
await mkdir(out, { recursive: true });

// A folded map with a red marked trail and a blue "you are here" dot.
const icon = (pad) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" fill="#0B3D2E"/>
  <g transform="translate(${pad} ${pad}) scale(${(512 - 2 * pad) / 512})">
    <path d="M64 120 L192 72 L320 120 L448 72 L448 392 L320 440 L192 392 L64 440 Z" fill="#F4F1E6"/>
    <path d="M192 72 L192 392 M320 120 L320 440" stroke="#C9C2AA" stroke-width="10"/>
    <path d="M100 380 C 170 330, 150 250, 230 230 S 330 170, 400 120" stroke="#fff" stroke-width="40" fill="none" stroke-linecap="round"/>
    <path d="M100 380 C 170 330, 150 250, 230 230 S 330 170, 400 120" stroke="#E8261C" stroke-width="22" fill="none" stroke-linecap="round"/>
    <circle cx="230" cy="230" r="34" fill="#1E6FFF" stroke="#fff" stroke-width="12"/>
  </g>
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [name, size, pad] of [["icon-192.png", 192, 24], ["icon-512.png", 512, 24], ["icon-maskable-512.png", 512, 80]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0">${icon(pad).replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body></html>`);
  await page.screenshot({ path: out + name, clip: { x: 0, y: 0, width: size, height: size } });
}
await browser.close();
console.log("icons written to", out);
