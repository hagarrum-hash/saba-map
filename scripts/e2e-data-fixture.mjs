// Adds e2e/fixtures/pois-index.json and hikes.json to the local test data (public/data, not
// in git) and to its manifest, so the e2e tests have point texts near Mount
// Tabor. Run once after getting the local data: node scripts/e2e-data-fixture.mjs
// (then npm run build). Safe to run again.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const mUrl = new URL("../public/data/manifest.json", import.meta.url);
const m = JSON.parse(readFileSync(mUrl, "utf-8"));
for (const [name, role] of [["pois-index.json", "pois-index"], ["hikes.json", "hikes"]]) {
  const body = readFileSync(new URL(`../e2e/fixtures/${name}`, import.meta.url));
  writeFileSync(new URL(`../public/data/${name}`, import.meta.url), body);
  m.files = m.files.filter((f) => f.role !== role);
  m.files.push({
    name, role, bytes: body.length,
    sha256: createHash("sha256").update(body).digest("hex"), data_date: "2026-12-15",
  });
  console.log(`${name} fixture:`, body.length, "bytes");
}
writeFileSync(mUrl, JSON.stringify(m, null, 1));
