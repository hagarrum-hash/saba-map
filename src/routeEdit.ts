// Editing a planned route by dragging its line: where the dropped point goes
// among the route's points. Pure functions; the map side is in mapScreen.ts.
import type { LonLat } from "./geo";

/** Squared distance in "degrees", corrected for latitude: enough to compare. */
function d2(a: LonLat, b: LonLat): number {
  const k = Math.cos((a[1] * Math.PI) / 180);
  const dx = (a[0] - b[0]) * k, dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

function nearest(coords: LonLat[], p: LonLat, from = 0): number {
  let best = from, bestD = Infinity;
  for (let i = from; i < coords.length; i++) {
    const d = d2(coords[i], p);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** Squared distance from p to the segment a-b (same units as d2). */
function segD2(p: LonLat, a: LonLat, b: LonLat): number {
  const k = Math.cos((p[1] * Math.PI) / 180);
  const ax = (a[0] - p[0]) * k, ay = a[1] - p[1];
  const bx = (b[0] - p[0]) * k, by = b[1] - p[1];
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
  const x = ax + t * dx, y = ay + t * dy;
  return x * x + y * y;
}

/** The segment (from index i to i+1) nearest p: a grab is on the line, often
 *  far from any of its vertices on a long straight part. */
function nearestSegment(coords: LonLat[], p: LonLat): number {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < coords.length - 1; i++) {
    const d = segD2(p, coords[i], coords[i + 1]);
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/** What to edit: the way out of an out-and-back route (the way back mirrors
 *  it), and the route's points: the known ones, or its two ends. */
export function editWaypoints(coords: LonLat[], waypoints: LonLat[] | undefined, outAndBack: boolean): { out: LonLat[]; wps: LonLat[] } {
  const out = outAndBack ? coords.slice(0, Math.floor(coords.length / 2) + 1) : coords;
  return { out, wps: waypoints ?? [out[0], out[out.length - 1]] };
}

/** The route's points with `drop` added in the leg where the line was
 *  grabbed. `known` is where the route planner put each point (its `at`).
 *  Without it each point is found along the line after the previous one, so
 *  a loop (which ends where it starts) keeps its order. */
export function insertVia(out: LonLat[], wps: LonLat[], grab: LonLat, drop: LonLat, known?: number[]): LonLat[] {
  let at = known && known.length === wps.length ? known : null;
  if (!at) {
    at = [];
    for (let k = 0; k < wps.length; k++) at.push(nearest(out, wps[k], k === 0 ? 0 : at[k - 1]));
  }
  const g = nearestSegment(out, grab);
  let leg = 0;
  for (let k = 0; k < wps.length - 1; k++) if (at[k] <= g) leg = k;
  return [...wps.slice(0, leg + 1), drop, ...wps.slice(leg + 1)];
}
