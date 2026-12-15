// A tap on a point of interest: its card with the kind, its text (from
// OpenStreetMap or Hebrew Wikipedia), the distance and "תכנן מסלול לכאן".
import { airDistanceM, bearingDeg, compassWord, formatDistance, type LonLat } from "../geo";
import { POI_TYPES, type PoiKind } from "../legend";
import { button, h, ICONS, openSheet, toast } from "./dom";
import type { MapScreen } from "./mapScreen";
import { showPlanned } from "./planUi";
import { loadPoiIndex, sourceLine } from "./poiIndex";

/** Plan from Grandpa's position to a place and show the route card. */
export async function planFromMe(ms: MapScreen, to: LonLat, name: string): Promise<void> {
  const f = ms.locator.fix;
  if (!f || !ms.router) {
    toast(!ms.router ? "כדי לתכנן מסלולים צריך עדכון למפה." : "עדיין לא נמצא מיקום. לחצו קודם על 'איפה אני?'.", 6000, "toast-warn");
    return;
  }
  const r = await ms.router.route([[f.lon, f.lat], to]);
  if (!r.ok) {
    toast(r.reason === "far" ? "אחת הנקודות רחוקה מכל שביל או דרך במפה." : "אין דרך שמחברת לנקודה הזו בשבילים שבמפה.", 7000, "toast-warn");
    return;
  }
  showPlanned(ms, r.coords, r.lengthM, r.byClass, r.snapM,
    { title: `מסלול אל ${name}`, waypoints: [[f.lon, f.lat], to], at: r.at });
}

export interface PoiClick { kind: string; name?: string; ele?: number; i?: number; lon: number; lat: number }

export async function openPoiCard(ms: MapScreen, d: PoiClick): Promise<void> {
  const type = POI_TYPES[d.kind as PoiKind];
  if (!type) return;
  const row = d.i !== undefined ? (await loadPoiIndex(ms))[d.i] : undefined;
  const name = d.name ?? row?.[0];
  const at: LonLat = [d.lon, d.lat];
  const lines: (HTMLElement | null)[] = [
    h("h2", {}, name ?? type.labelHe),
    h("p", { class: "note" }, name ? type.labelHe + (d.ele !== undefined ? `, גובה ${d.ele} מטר` : "") : ""),
  ];
  if (row?.[4]) {
    lines.push(h("p", { class: "poi-text" }, row[4]), h("p", { class: "note" }, sourceLine(row[5], row[6] ?? "")));
  } else {
    lines.push(h("p", {}, type.sentenceHe));
  }
  const fix = ms.locator.fix;
  if (fix) {
    const me: LonLat = [fix.lon, fix.lat];
    lines.push(h("p", { class: "big" }, `בקו אווירי: ${formatDistance(airDistanceM(me, at))}, לכיוון ${compassWord(bearingDeg(me, at))}`));
  }
  lines.push(button(ICONS.howFar, "תכנן מסלול לכאן מהמקום שלי", () => void planFromMe(ms, at, name ?? type.labelHe), "btn btn-primary"));
  openSheet(lines.filter(Boolean) as HTMLElement[]);
}

export function mountPoiCards(ms: MapScreen): void {
  window.addEventListener("saba-poi-click", ((ev: CustomEvent<PoiClick>) => void openPoiCard(ms, ev.detail)) as EventListener);
}
