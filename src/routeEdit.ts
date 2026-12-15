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

/** What to edit: the way out of an out-and-back route (the way back mirrors
 *  it), and the route's points: the known ones, or its two ends. */
export function editWaypoints(coords: LonLat[], waypoints: LonLat[] | undefined, outAndBack: boolean): { out: LonLat[]; wps: LonLat[] } {
  const out = outAndBack ? coords.slice(0, Math.floor(coords.length / 2) + 1) : coords;
  return { out, wps: waypoints ?? [out[0], out[out.length - 1]] };
}

/** The route's points with `drop` added in the leg where the line was
 *  grabbed. Each point is found along the line after the previous one, so a
 *  loop (which ends where it starts) keeps its order. */
export function insertVia(out: LonLat[], wps: LonLat[], grab: LonLat, drop: LonLat): LonLat[] {
  const at: number[] = [];
  for (let k = 0; k < wps.length; k++) at.push(nearest(out, wps[k], k === 0 ? 0 : at[k - 1]));
  const g = nearest(out, grab);
  let leg = 0;
  for (let k = 0; k < wps.length - 1; k++) if (at[k] <= g) leg = k;
  return [...wps.slice(0, leg + 1), drop, ...wps.slice(leg + 1)];
}
