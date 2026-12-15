// The texts of the named points (pois-index.json, built by pipeline/wiki.py),
// read once from the phone's copy.
import type { PoiRow } from "../alongRoute";
import type { MapScreen } from "./mapScreen";

let cache: Promise<PoiRow[]> | null = null;

export function loadPoiIndex(ms: MapScreen): Promise<PoiRow[]> {
  return (cache ??= (async () => {
    const f = ms.files.get("pois-index");
    try {
      return f ? (JSON.parse(await f.text()) as PoiRow[]) : [];
    } catch {
      return [];
    }
  })());
}

/** Where a point's text comes from, said on its card (the licence asks for it). */
export function sourceLine(source: string): string {
  if (source === "wiki") return "מתוך ויקיפדיה העברית (CC BY-SA).";
  if (source === "osm") return "מתוך OpenStreetMap.";
  return "";
}
