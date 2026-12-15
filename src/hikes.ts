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
