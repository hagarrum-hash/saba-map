// "בדרך תעברו ליד": the named points a route passes, from pois-index.json
// (built by pipeline/wiki.py).
import type { LonLat } from "./geo";

/** [name, kind, lon, lat, text, source, article]; source "osm", "wiki" or "";
 *  article: the Hebrew Wikipedia title a "wiki" text came from. */
export type PoiRow = [string, string, number, number, string, string, string?];

export interface PointAlong { name: string; kind: string; at: LonLat; alongM: number; text: string; source: string; article: string }

/** Which kinds stay first when there are too many points. */
export const RANK = ["spring", "viewpoint", "ruins", "peak", "waterfall", "cave", "tomb", "memorial", "worship",
  "cemetery", "well", "drinking_water", "camp", "shelter", "water_tower", "tower", "fuel", "parking"];

const CELL_M = 250;

/** Named points within `nearM` of the route, in walking order, at most `max`.
 *  The route is put in local metres once, and its segments in a grid, so a
 *  long route through a town of named points stays quick. */
export function pointsAlong(coords: LonLat[], rows: PoiRow[], nearM = 100, max = 12): PointAlong[] {
  if (coords.length < 2) return [];
  const lat0 = coords.reduce((s, c) => s + c[1], 0) / coords.length;
  const ky = 111_320, kx = ky * Math.cos((lat0 * Math.PI) / 180);
  const lon0 = coords[0][0];
  const xy = coords.map(([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * ky] as const);
  const cum = [0];
  for (let i = 1; i < xy.length; i++) cum.push(cum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
  const grid = new Map<string, number[]>();
  for (let i = 0; i < xy.length - 1; i++) {
    const [ax, ay] = xy[i], [bx, by] = xy[i + 1];
    const x0 = Math.floor((Math.min(ax, bx) - nearM) / CELL_M), x1 = Math.floor((Math.max(ax, bx) + nearM) / CELL_M);
    const y0 = Math.floor((Math.min(ay, by) - nearM) / CELL_M), y1 = Math.floor((Math.max(ay, by) + nearM) / CELL_M);
    for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) {
      const k = `${gx},${gy}`;
      const list = grid.get(k);
      if (list) list.push(i); else grid.set(k, [i]);
    }
  }
  const found: PointAlong[] = [];
  for (const [name, kind, lon, lat, text, source, article] of rows) {
    const px = (lon - lon0) * kx, py = (lat - lat0) * ky;
    const segs = grid.get(`${Math.floor(px / CELL_M)},${Math.floor(py / CELL_M)}`);
    if (!segs) continue;
    let best = Infinity, bestAlong = 0;
    for (const i of segs) {
      const [ax, ay] = xy[i], [bx, by] = xy[i + 1];
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      const along = cum[i] + t * Math.sqrt(len2);
      // Equal distances (the way back over the way out): the first passing.
      if (d < best - 1e-6 || (Math.abs(d - best) <= 1e-6 && along < bestAlong)) { best = d; bestAlong = along; }
    }
    if (best <= nearM) found.push({ name, kind, at: [lon, lat], alongM: bestAlong, text, source, article: article ?? "" });
  }
  const rank = (k: string) => (RANK.includes(k) ? RANK.indexOf(k) : RANK.length);
  const kept = found.length <= max ? found
    : [...found].sort((a, b) => rank(a.kind) - rank(b.kind) || a.alongM - b.alongM).slice(0, max);
  return kept.sort((a, b) => a.alongM - b.alongM);
}
