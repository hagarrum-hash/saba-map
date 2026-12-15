// "טיולים מוכנים": the ready hikes nearest Grandpa (hikes.json from the map
// build), each opening as a planned route's card.
import { colorsLabel, TRAIL_COLORS, type TrailColorKey } from "../legend";
import { formatDistance, lineLengthM, type LonLat } from "../geo";
import { MARKED } from "../routing/graph";
import { nearestHikes, type Hike } from "../hikes";
import { button, h, ICONS, openScreen } from "./dom";
import type { MapScreen } from "./mapScreen";
import { showPlanned } from "./planUi";
import { sourceLine } from "./poiIndex";

let cache: Promise<Hike[]> | null = null;

export function loadHikes(ms: MapScreen): Promise<Hike[]> {
  return (cache ??= (async () => {
    const f = ms.files.get("hikes");
    try {
      return f ? (JSON.parse(await f.text()) as Hike[]) : [];
    } catch {
      return [];
    }
  })());
}

/** A ready hike as a planned route: start and end are its points, so a drag
 *  of its line, "הלוך וחזור" and "צא לדרך" all work as usual. */
export function showHike(ms: MapScreen, hike: Hike): void {
  const line = hike.line;
  const lengthM = lineLengthM(line);
  const byClass = [0, 0, 0, 0, 0];
  byClass[MARKED] = lengthM; // a marked hiking route
  const last = line.length - 1, mid = Math.floor(last / 2);
  const loop = hike.loop && line.length > 2;
  showPlanned(ms, line, lengthM, byClass, [0, 0], {
    title: hike.name,
    explanation: hike.text || undefined,
    credit: hike.text ? sourceLine(hike.source, hike.article ?? "") : undefined,
    waypoints: loop ? [line[0], line[mid], line[last]] : [line[0], line[last]],
    at: loop ? [0, mid, last] : [0, last],
    loop,
  });
}

export async function openHikes(ms: MapScreen): Promise<void> {
  const hikes = await loadHikes(ms);
  const fix = ms.locator.fix;
  const c = ms.map.getCenter();
  const me: LonLat = fix ? [fix.lon, fix.lat] : [c.lng, c.lat];
  const near = nearestHikes(hikes, me);
  const from = fix ? "ממך" : "ממרכז המפה";
  const body: Node[] = [];
  if (!hikes.length) {
    body.push(h("p", { class: "big" }, "הטיולים המוכנים יגיעו בעדכון הבא של המפה."));
  } else if (!near.length) {
    body.push(h("p", { class: "big" }, "אין טיולים מוכנים במרחק 40 ק״מ. הזיזו את המפה לאזור אחר ונסו שוב."));
  } else {
    body.push(h("p", { class: "note" }, `שבילים מסומנים עם שם, באורך 2 עד 20 ק״מ, הקרובים ${from} ראשונים.`));
  }
  const screen = openScreen("טיולים מוכנים", body);
  const host = screen.el.querySelector(".screen-body")!;
  for (const { hike, distanceM } of near) {
    const colour = hike.color ? (TRAIL_COLORS[hike.color as TrailColorKey] ? colorsLabel(hike.color, false) : "") : "";
    host.append(h("article", { class: "route-card hike-card" },
      h("h2", {}, hike.name),
      h("p", { class: "number" }, `${formatDistance(hike.km * 1000)} לאורך המסלול`),
      h("p", {}, [hike.loop ? "מסלול מעגלי" : "מנקודה לנקודה", colour ? `סימון ${colour}` : ""].filter(Boolean).join(" · ")),
      h("p", {}, `${formatDistance(distanceM)} ${from} בקו אווירי`),
      hike.text ? h("p", { class: "note" }, hike.text.length > 140 ? `${hike.text.slice(0, 140)}…` : hike.text) : null,
      button(ICONS.map, "הראה במפה", () => { screen.close(); showHike(ms, hike); }, "btn btn-primary")));
  }
}
