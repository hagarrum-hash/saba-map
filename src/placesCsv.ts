// The place list for Grandpa's Claude project (scripts/claude-project.ts):
// the places a walk can start at, pass or reach, with a Hebrew name, so Claude
// copies their exact coordinates into a route link. Only type imports and
// .ts paths: Node scripts load this file directly.
import { KIND_HE } from "./placeKinds.ts";
import type { Place } from "./placesSearch.ts";

export const KEEP_KINDS: ReadonlySet<string> = new Set([
  "parking", "spring", "viewpoint", "peak", "reserve", "ruins", "waterfall", "cave", "stream",
  "water", "drinking_water", "camp", "landform", "village", "town", "locality",
]);

const HEBREW = /[א-ת]/;

/** RFC 4180: quote only when needed. */
const field = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function placesCsv(places: Place[]): string {
  const rows = places
    .filter(([name, kind]) => KEEP_KINDS.has(kind) && HEBREW.test(name))
    .map(([name, kind, lon, lat, other]) =>
      [field(name), field(KIND_HE[kind] ?? kind), lat.toFixed(5), lon.toFixed(5), field(other)].join(","));
  return ["name,kind,lat,lon,other_name", ...rows].join("\n");
}
