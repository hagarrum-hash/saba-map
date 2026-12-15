// Ready hikes (hikes.json, built by pipeline/hikes.py): named OSM hiking
// routes of 2–20 km, each one line, with a text when there is one.
import { airDistanceM, type LonLat } from "./geo";

export interface Hike {
  id: number;
  name: string;
  /** Trail colour key ("red", "blue"...), or "". */
  color: string;
  km: number;
  /** Ends where it starts. */
  loop: boolean;
  text: string;
  /** "osm", "wiki" or "". */
  source: string;
  /** The Hebrew Wikipedia article of a "wiki" text. */
  article?: string;
  line: LonLat[];
}

export interface NearHike { hike: Hike; distanceM: number }

/** The hikes nearest `me` (by the nearest point of each), closest first. */
export function nearestHikes(hikes: Hike[], me: LonLat, max = 15, maxKm = 40): NearHike[] {
  const pad = maxKm / 90; // degrees, generous: a quick box before measuring
  const out: NearHike[] = [];
  for (const hike of hikes) {
    let best = Infinity;
    for (const p of hike.line) {
      if (Math.abs(p[0] - me[0]) > pad || Math.abs(p[1] - me[1]) > pad) continue;
      best = Math.min(best, airDistanceM(me, p));
    }
    if (best <= maxKm * 1000) out.push({ hike, distanceM: best });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM).slice(0, max);
}

/** The hike from where Grandpa is: a hike from point to point starts at the
 *  end nearer him (or he would "arrive" at once and get no off-route alerts);
 *  a loop starts at its point nearest him. */
export function orientHike(line: LonLat[], loop: boolean, me: LonLat): LonLat[] {
  if (line.length < 2) return line;
  if (!loop) {
    return airDistanceM(me, line[line.length - 1]) < airDistanceM(me, line[0]) ? [...line].reverse() : line;
  }
  const ring = line.slice(0, -1); // the last point closes the ring
  let k = 0;
  ring.forEach((p, i) => { if (airDistanceM(me, p) < airDistanceM(me, ring[k])) k = i; });
  const turned = [...ring.slice(k), ...ring.slice(0, k)];
  return [...turned, turned[0]];
}

/** Route points along a hike, evenly by distance, about one a kilometre (at
 *  least its ends, three for a loop, at most six): a drag of its line then
 *  re-plans only short legs, which follow the marked trail. */
export function seedWaypoints(line: LonLat[], loop: boolean): { waypoints: LonLat[]; at: number[] } {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + airDistanceM(line[i - 1], line[i]));
  const total = cum[cum.length - 1];
  const n = Math.min(6, Math.max(loop ? 3 : 2, Math.round(total / 1000) + 1));
  const at: number[] = [0];
  for (let j = 1; j < n - 1; j++) {
    const target = (total * j) / (n - 1);
    let k = at[at.length - 1] + 1;
    while (k < line.length - 2 && cum[k] < target) k++;
    at.push(k);
  }
  at.push(line.length - 1);
  return { waypoints: at.map((k) => line[k]), at };
}
