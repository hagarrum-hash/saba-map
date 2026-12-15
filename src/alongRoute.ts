// "בדרך תעברו ליד": the named points a route passes, from pois-index.json
// (built by pipeline/wiki.py).
import { projectOnLine, type LonLat } from "./geo";

/** [name, kind, lon, lat, text, source]; source "osm", "wiki" or "". */
export type PoiRow = [string, string, number, number, string, string];

export interface PointAlong { name: string; kind: string; at: LonLat; alongM: number; text: string; source: string }

/** Which kinds stay first when there are too many points. */
const RANK = ["spring", "viewpoint", "ruins", "peak", "waterfall", "cave", "tomb", "memorial", "worship",
  "cemetery", "well", "drinking_water", "camp", "shelter", "water_tower", "tower", "fuel", "parking"];

/** Named points within `nearM` of the route, in walking order, at most `max`. */
export function pointsAlong(coords: LonLat[], rows: PoiRow[], nearM = 100, max = 12): PointAlong[] {
  if (coords.length < 2) return [];
  // A box around the route first: projecting thousands of points is slow.
  const pad = nearM / 90_000;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [lon, lat] of coords) {
    w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat);
  }
  const found: PointAlong[] = [];
  for (const [name, kind, lon, lat, text, source] of rows) {
    if (lon < w - pad || lon > e + pad || lat < s - pad || lat > n + pad) continue;
    const p = projectOnLine(coords, [lon, lat]);
    if (p.offLineM <= nearM) found.push({ name, kind, at: [lon, lat], alongM: p.alongM, text, source });
  }
  const rank = (k: string) => (RANK.includes(k) ? RANK.indexOf(k) : RANK.length);
  const kept = found.length <= max ? found
    : [...found].sort((a, b) => rank(a.kind) - rank(b.kind) || a.alongM - b.alongM).slice(0, max);
  return kept.sort((a, b) => a.alongM - b.alongM);
}
