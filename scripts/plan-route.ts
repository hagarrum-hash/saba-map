// Plan a route on the computer with the same walking network as the app, and
// write a GPX file the family imports on Grandpa's phone ("המסלולים שלי").
// Free: no API. Run with Node 23+ (type stripping):
//
//   node scripts/plan-route.ts --name "עין חרוד ובחזרה" --point "35.39,32.687" --point "עין חרוד" --back --out route.gpx
//
// A --point is "lon,lat" or a place name (first match from places-index.json;
// the matches are printed so they can be checked).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { parseGraph, planRoute, Planner } from "../src/routing/graph.ts";

type LonLat = [number, number];
type Place = [string, string, number, number, string];

const args = process.argv.slice(2);
const opt = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const all = (k: string) => args.flatMap((a, i) => (a === k ? [args[i + 1]] : []));
const dataDir = opt("--data") ?? "public/data";
const name = opt("--name") ?? "מסלול";
const out = opt("--out") ?? "route.gpx";
const back = args.includes("--back");

const norm = (s: string) => s.replace(/[\u0591-\u05C7]/g, "").replace(/["'׳״`\-–]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
const placesPath = `${dataDir}/places-index.json`;
const places: Place[] = existsSync(placesPath) ? JSON.parse(readFileSync(placesPath, "utf-8")) : [];

function resolve(p: string): LonLat {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(p);
  if (m) return [Number(m[1]), Number(m[2])];
  const q = norm(p);
  const found = places.filter((x) => norm(x[0]).includes(q) || norm(x[4]).includes(q))
    .sort((a, b) => (norm(b[0]) === q ? 1 : 0) - (norm(a[0]) === q ? 1 : 0));
  if (!found.length) throw new Error(`no place named ${p}`);
  console.log(`"${p}":`, found.slice(0, 5).map((x) => `${x[0]} (${x[1]}) ${x[2]},${x[3]}`).join(" | "));
  return [found[0][2], found[0][3]];
}

const routingPath = existsSync(`${dataDir}/routing.bin.zip`) ? `${dataDir}/routing.bin.zip` : `${dataDir}/routing.bin`;
const raw = gunzipSync(readFileSync(routingPath));
const graph = parseGraph(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const points = all("--point").map(resolve);
if (points.length < 2) throw new Error("give at least two --point");
const r = planRoute(new Planner(graph), points);
if (!r.ok) throw new Error(`no route: ${r.reason} at point ${r.index + 1}`);
let coords = r.coords, length = r.lengthM, marked = r.byClass[0];
if (back) {
  coords = [...coords, ...[...coords].reverse().slice(1)];
  length *= 2;
  marked *= 2;
}
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="saba-map plan-route" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>${esc(name)}</name><trkseg>
${coords.map(([x, y]) => `    <trkpt lat="${y.toFixed(6)}" lon="${x.toFixed(6)}"/>`).join("\n")}
  </trkseg></trk>
</gpx>
`;
writeFileSync(out, gpx, "utf-8");
console.log(JSON.stringify({
  out, km: Math.round(length / 100) / 10, marked_percent: Math.round((100 * marked) / length),
  off_path_m: r.snapM.map(Math.round),
  metres_by_kind: Object.fromEntries(["marked", "path", "minor_road", "road", "main_road"]
    .map((k, i) => [k, Math.round((r.byClass[i] ?? 0) * (back ? 2 : 1))])),
}));
