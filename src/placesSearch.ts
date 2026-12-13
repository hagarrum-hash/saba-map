// Search named places on the phone (places-index.json and My points). Used by
// "חפש מקום" (free, offline) and by the route assistant's search_places tool.
import { airDistanceM, type LonLat } from "./geo";

/** [name, kind, lon, lat, name_en] from pipeline/places.py */
export type Place = [string, string, number, number, string];

export const KIND_HE: Record<string, string> = {
  town: "עיר", village: "יישוב", locality: "מקום", peak: "פסגה", spring: "מעיין", cave: "מערה",
  water: "מים", landform: "תוואי שטח", waterfall: "מפל", stream: "נחל", viewpoint: "תצפית",
  camp: "חניון", attraction: "אתר", ruins: "עתיקות", reserve: "שמורה או גן", parking: "חניה",
  drinking_water: "מי שתייה", my_point: "נקודה שלי",
};

/** Hebrew without niqqud and punctuation, lower case, single spaces. */
export function normalize(s: string): string {
  return s.replace(/[֑-ׇ]/g, "").replace(/["'׳״`\-–]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

export interface Match {
  name: string;
  kind: string;
  kindHe: string;
  lon: number;
  lat: number;
  /** metres from `near`, when given */
  distanceM: number | null;
}

/** Best matches first: exact name, then starts with, then contains, then all
 *  words; My points get a small bonus; ties go to the nearer place. */
export function searchPlaces(places: Place[], query: string, near: LonLat | null, limit = 8): Match[] {
  const q = normalize(query);
  if (!q) return [];
  const words = q.split(" ");
  const scored: { p: Place; score: number; d: number }[] = [];
  for (const p of places) {
    const n = normalize(p[0]), e = normalize(p[4]);
    let score = 0;
    if (n === q || e === q) score = 4;
    else if (n.startsWith(q) || e.startsWith(q)) score = 3;
    else if (n.includes(q) || e.includes(q)) score = 2;
    else if (words.every((w) => n.includes(w) || e.includes(w))) score = 1;
    if (!score) continue;
    if (p[1] === "my_point") score += 1;
    scored.push({ p, score, d: near ? airDistanceM(near, [p[2], p[3]]) : 0 });
  }
  scored.sort((a, b) => b.score - a.score || a.d - b.d);
  return scored.slice(0, limit).map(({ p, d }) => ({
    name: p[0], kind: p[1], kindHe: KIND_HE[p[1]] ?? p[1], lon: p[2], lat: p[3], distanceM: near ? d : null,
  }));
}
