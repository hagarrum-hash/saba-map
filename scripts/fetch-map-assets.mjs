// Downloads the map glyphs (fonts) and sprite into public/, so the app never
// loads them from the network at runtime (CLAUDE.md 6.5, 7, 12).
// Run once with `node scripts/fetch-map-assets.mjs`; the result is committed.
//
// Source: Protomaps basemaps-assets (fonts: SIL Open Font License; sprites: CC0).
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://protomaps.github.io/basemaps-assets";
const FONTS = ["Noto Sans Regular", "Noto Sans Medium"];
const SPRITE = "sprites/v4/light";
const OUT = fileURLToPath(new URL("../public/", import.meta.url));

async function get(url) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url);
    if (res.ok) return new Uint8Array(await res.arrayBuffer());
    if (res.status === 404) return null;
    await new Promise((r) => setTimeout(r, 500 * attempt));
  }
  throw new Error(`failed: ${url}`);
}

let total = 0;
for (const font of FONTS) {
  const dir = join(OUT, "fonts", font);
  await mkdir(dir, { recursive: true });
  let count = 0;
  const ranges = [];
  for (let start = 0; start < 65536; start += 256) ranges.push(`${start}-${start + 255}`);
  // A few at a time, to be polite to the server.
  for (let i = 0; i < ranges.length; i += 8) {
    await Promise.all(ranges.slice(i, i + 8).map(async (range) => {
      const data = await get(`${BASE}/fonts/${encodeURIComponent(font)}/${range}.pbf`);
      if (!data) return;
      await writeFile(join(dir, `${range}.pbf`), data);
      total += data.length;
      count++;
    }));
  }
  console.log(`${font}: ${count} ranges`);
}

await mkdir(join(OUT, "sprites"), { recursive: true });
for (const suffix of [".json", ".png", "@2x.json", "@2x.png"]) {
  const data = await get(`${BASE}/${SPRITE}${suffix}`);
  if (!data) throw new Error(`missing sprite ${suffix}`);
  await writeFile(join(OUT, "sprites", `light${suffix}`), data);
  total += data.length;
}
console.log(`total ${(total / 1024 / 1024).toFixed(1)} MB`);
