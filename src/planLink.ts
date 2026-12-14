// A route link from Grandpa's Claude: sabamap://open?p=LAT,LON&p=...&back=1&km=6
// (open.html turns the https link Claude writes into this). Claude only chooses
// points from the place list; the app's own router draws the route.
import { airDistanceM, formatDistance, type LonLat } from "./geo";
import type { Place } from "./placesSearch";

export interface PlanLink {
  /** [lon, lat], 1 to 8, in walking order */
  points: LonLat[];
  back: boolean;
  /** the most Grandpa asked to walk, if he said */
  km: number | null;
}

const inIsrael = (lon: number, lat: number) => lon >= 34.2 && lon <= 35.95 && lat >= 29.45 && lat <= 33.35;
/** Markdown can leave ")", ".", "**" and the like on the end of a link. */
const clean = (v: string) => v.replace(/[^0-9]+$/, "");

function point(v: string): LonLat | null {
  const parts = clean(v).split(",");
  if (parts.length !== 2) return null;
  const [a, b] = parts.map(Number);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (inIsrael(b, a)) return [b, a]; // lat,lon as asked
  if (inIsrael(a, b)) return [a, b]; // Claude wrote lon,lat
  return null;
}

/** The scheme and host are checked on the text itself: older Android WebViews
 *  parse sabamap://open?... with an empty host. */
const LINK = /^sabamap:\/\/open(?:[/?#]|$)/;

export function parsePlanLink(url: string): PlanLink | null {
  if (!LINK.test(url)) return null;
  const q = url.indexOf("?");
  const params = new URLSearchParams(q < 0 ? "" : url.slice(q + 1).split("#")[0]);
  const raw = params.getAll("p");
  if (raw.length < 1 || raw.length > 8) return null;
  const points: LonLat[] = [];
  for (const v of raw) {
    const p = point(v);
    if (!p) return null;
    points.push(p);
  }
  const back = clean(params.get("back") ?? "") === "1";
  const kmRaw = Number(clean(params.get("km") ?? ""));
  const km = params.has("km") && kmRaw >= 0.5 && kmRaw <= 40 ? kmRaw : null;
  return { points, back, km };
}

/** Name of the nearest place within maxM metres, else null. */
export function nameAt(p: LonLat, places: Place[], maxM = 300): string | null {
  let best: string | null = null, bestD = maxM;
  for (const pl of places) {
    const d = airDistanceM(p, [pl[2], pl[3]]);
    if (d <= bestD) { bestD = d; best = pl[0]; }
  }
  return best;
}

export function linkTitle(names: string[], back: boolean): string {
  const first = names[0], last = names[names.length - 1];
  if (names.length > 2 && first === last) return `מסלול מ-Claude: סיבוב מ${first}`;
  return `מסלול מ-Claude: אל ${last}${back ? " ובחזרה" : ""}`;
}

export function linkExplanation(names: string[], lengthM: number, km: number | null): string {
  const stops = `דרך: ${names.join(" ← ")}.`;
  if (km === null || lengthM <= km * 1000 * 1.05) return stops;
  return `${stops} המסלול יצא ${formatDistance(lengthM)} לאורך המסלול, יותר מ-${km} ק״מ שביקשת.`;
}

/** True when the link should be handled: the same link again within the
 *  window (cold start reports it twice; a double tap) is ignored. */
export function createDeduper(windowMs = 5000): (url: string, nowMs: number) => boolean {
  let last = "", at = -Infinity;
  return (url, nowMs) => {
    if (url === last && nowMs - at < windowMs) return false;
    last = url;
    at = nowMs;
    return true;
  };
}

/** The link that started the app is reported again after every reload of the
 *  page (Capacitor keeps the launch intent). Remember the one already shown. */
export function createLaunchMemory(
  store: Pick<Storage, "getItem" | "setItem">, key = "saba-map:launch-link",
): { seen: (url: string) => boolean; remember: (url: string) => void } {
  return {
    seen: (url) => store.getItem(key) === url,
    remember: (url) => store.setItem(key, url),
  };
}
