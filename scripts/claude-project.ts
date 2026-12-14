// Writes the one-time setup folder for Grandpa's Claude project: the place
// list (places.csv), the project instructions and the family's steps.
// The folder stays on this computer; nothing here is published.
//   node scripts/claude-project.ts [--data public/data] --out "../הגדרת Claude לסבא"
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { placesCsv } from "../src/placesCsv.ts";
import type { Place } from "../src/placesSearch.ts";

const args = process.argv.slice(2);
const arg = (name: string, dflt?: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const data = arg("--data", "public/data")!;
const out = arg("--out");
if (!out) {
  console.error('usage: node scripts/claude-project.ts [--data public/data] --out "<folder>"');
  process.exit(2);
}

const places = JSON.parse(readFileSync(join(data, "places-index.json"), "utf-8")) as Place[];
const csv = placesCsv(places);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "places.csv"), csv + "\n", "utf-8");
const docs = fileURLToPath(new URL("../docs/claude-project/", import.meta.url));
for (const f of ["instructions.txt", "README.txt"]) copyFileSync(join(docs, f), join(out, f));
console.log(`${csv.split("\n").length - 1} places written to ${join(out, "places.csv")}`);
