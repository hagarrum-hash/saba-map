// All distances are computed in geographic coordinates with Turf, never in
// pixels (CLAUDE.md 9). Every number shown to Grandpa goes through format*
// here, so it always has a unit.
import { distance } from "@turf/distance";
import { length } from "@turf/length";
import { bearing } from "@turf/bearing";
import { lineSlice } from "@turf/line-slice";
import { nearestPointOnLine } from "@turf/nearest-point-on-line";
import { lineString, point } from "@turf/helpers";
import type { Feature, LineString } from "geojson";

export type LonLat = [number, number];

/** Straight-line ("בקו אווירי") distance in metres. */
export function airDistanceM(a: LonLat, b: LonLat): number {
  return distance(point(a), point(b), { units: "meters" });
}

/** A route through 3 or more points that ends where it started (a loop). */
export function closesLoop(points: LonLat[], maxM = 50): boolean {
  return points.length >= 3 && airDistanceM(points[0], points[points.length - 1]) <= maxM;
}

/** Length along a line in metres. */
export function lineLengthM(coords: LonLat[]): number {
  if (coords.length < 2) return 0;
  return length(lineString(coords), { units: "meters" });
}

/** Bearing from a to b in degrees, 0 = north, clockwise, 0..360. */
export function bearingDeg(a: LonLat, b: LonLat): number {
  return (bearing(point(a), point(b)) + 360) % 360;
}

/** The part of a line between the points on it nearest to a and b. */
export function sliceLine(coords: LonLat[], a: LonLat, b: LonLat): Feature<LineString> {
  return lineSlice(point(a), point(b), lineString(coords));
}

export interface Projection {
  /** Closest point on the line. */
  point: LonLat;
  /** Distance from the given point to the line, metres. */
  offLineM: number;
  /** Distance along the line from its start to the closest point, metres. */
  alongM: number;
}

/** Project a point on a line: nearest point, distance to it, distance along. */
export function projectOnLine(coords: LonLat[], p: LonLat): Projection {
  const np = nearestPointOnLine(lineString(coords), point(p), { units: "meters" });
  return {
    point: np.geometry.coordinates as LonLat,
    offLineM: np.properties.dist ?? airDistanceM(p, np.geometry.coordinates as LonLat),
    alongM: np.properties.location ?? 0,
  };
}

const DIRECTIONS_HE = [
  "צפון", "צפון-מזרח", "מזרח", "דרום-מזרח",
  "דרום", "דרום-מערב", "מערב", "צפון-מערב",
];

/** Eight compass points in Hebrew. Each covers 45°, centred on its direction;
 *  a bearing exactly on a boundary (22.5°, 67.5° ...) goes clockwise. */
export function compassWord(deg: number): string {
  const d = ((deg % 360) + 360) % 360;
  return DIRECTIONS_HE[Math.floor((d + 22.5) / 45) % 8];
}

/** "350 מטר", "1.8 ק״מ", "124 ק״מ". Never a bare number. */
export function formatDistance(m: number): string {
  if (!Number.isFinite(m) || m < 0) return "לא ידוע";
  if (m < 10) return "פחות מ-10 מטר";
  if (m < 1000) return `${Math.round(m / 10) * 10} מטר`;
  if (m < 100_000) {
    const km = Math.round(m / 100) / 10;
    return km >= 100 ? `${Math.round(km)} ק״מ` : `${km.toFixed(1)} ק״מ`;
  }
  return `${Math.round(m / 1000)} ק״מ`;
}

/** Walking time (CLAUDE.md 8.6): distance at Grandpa's pace, plus 10 minutes
 *  per 100 m of climbing. Rounded to quarter hours, at least a quarter. */
export function estimateMinutes(distanceM: number, ascentM: number, paceKmh: number): number {
  const walking = (distanceM / 1000 / paceKmh) * 60;
  const climbing = (Math.max(0, ascentM) / 100) * 10;
  return Math.max(15, Math.round((walking + climbing) / 15) * 15);
}

const QUARTERS = ["", " ורבע", " וחצי", " ושלושת רבעי"];

/** "בערך שעה ורבע". Always "בערך" (8.6). Takes minutes already rounded. */
export function formatDuration(minutes: number): string {
  const q = Math.round(minutes / 15);
  const h = Math.floor(q / 4);
  const r = q % 4;
  if (h === 0) {
    return ["בערך רבע שעה", "בערך רבע שעה", "בערך חצי שעה", "בערך שלושת רבעי שעה"][r];
  }
  const hours = h === 1 ? "שעה" : h === 2 ? "שעתיים" : `${h} שעות`;
  return `בערך ${hours}${QUARTERS[r]}`;
}
