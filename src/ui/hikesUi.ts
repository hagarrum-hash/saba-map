// "טיולים מוכנים": the ready hikes nearest Grandpa (hikes.json from the map
// build), each opening as a planned route's card.
import { colorsLabel, TRAIL_COLORS, type TrailColorKey } from "../legend";
import { airDistanceM, formatDistance, lineLengthM, type LonLat } from "../geo";
import { MARKED } from "../routing/graph";
import { nearestHikes, orientHike, seedWaypoints, type Hike } from "../hikes";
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

/** A ready hike as a planned route, starting where Grandpa is (the nearer
 *  end, or a loop's nearest point), with points along it so that a drag of
 *  its line, "הלוך וחזור" and "צא לדרך" all work as usual. */
export function showHike(ms: MapScreen, hike: Hike): void {
  const fix = ms.locator.fix;
  const loop = hike.loop && hike.line.length > 2;
  const line = fix ? orientHike(hike.line, loop, [fix.lon, fix.lat]) : hike.line;
  const lengthM = lineLengthM(line);
  const byClass = [0, 0, 0, 0, 0];
  byClass[MARKED] = lengthM; // a marked hiking route
  const { waypoints, at } = seedWaypoints(line, loop);
  showPlanned(ms, line, lengthM, byClass, [0, 0], {
    title: hike.name,
    start: fix ? `ההתחלה מסומנת בעיגול: ${formatDistance(airDistanceM([fix.lon, fix.lat], line[0]))} ממך בקו אווירי.` : "ההתחלה מסומנת במפה בעיגול.",
    startMark: true,
    explanation: hike.text || undefined,
    credit: hike.text ? sourceLine(hike.source, hike.article ?? "") : undefined,
    waypoints, at, loop,
  });
}

/** Where to look for hikes: Grandpa's position, unless the map shows another
 *  area (a trip elsewhere), then the map's centre. */
function lookFrom(ms: MapScreen): { me: LonLat; mine: boolean } {
  const fix = ms.locator.fix;
  const c = ms.map.getCenter();
  const centre: LonLat = [c.lng, c.lat];
  if (fix && airDistanceM([fix.lon, fix.lat], centre) < 5000) return { me: [fix.lon, fix.lat], mine: true };
  return { me: centre, mine: false };
}

export async function openHikes(ms: MapScreen): Promise<void> {
  const hikes = await loadHikes(ms);
  const { me, mine } = lookFrom(ms);
  const near = nearestHikes(hikes, me);
  const from = mine ? "ממך" : "ממרכז המפה";
  const body: Node[] = [];
  if (!hikes.length) {
    body.push(h("p", { class: "big" }, "הטיולים המוכנים יגיעו בעדכון הבא של המפה."));
  } else if (!near.length) {
    body.push(h("p", { class: "big" }, "אין טיולים מוכנים עד 40 ק״מ בקו אווירי. הזיזו את המפה לאזור אחר ונסו שוב."));
  } else {
    body.push(h("p", { class: "note" },
      `שבילים מסומנים עם שם, באורך 2 עד 20 ק״מ. ${mine ? "הקרובים אליך" : "הקרובים למרכז המפה"} ראשונים.`));
  }
  const screen = openScreen("טיולים מוכנים", body);
  const host = screen.el.querySelector(".screen-body")!;
  for (const { hike, distanceM } of near) {
    const colour = hike.color && hike.color !== "other" && TRAIL_COLORS[hike.color as TrailColorKey] ? colorsLabel(hike.color, false) : "";
    host.append(h("article", { class: "route-card hike-card" },
      h("h2", {}, hike.name),
      h("p", { class: "number" }, `${formatDistance(hike.km * 1000)} לאורך המסלול`),
      h("p", {}, [hike.loop ? "מסלול מעגלי" : "מנקודה לנקודה", colour ? `סימון ${colour}` : ""].filter(Boolean).join(" · ")),
      h("p", {}, `${formatDistance(distanceM)} ${from} בקו אווירי`),
      hike.text ? h("p", { class: "note" }, hike.text.length > 140 ? `${hike.text.slice(0, 140)}…` : hike.text) : null,
      hike.text ? h("p", { class: "note" }, sourceLine(hike.source, hike.article ?? "")) : null,
      button(ICONS.map, "הראה במפה", () => { screen.close(); showHike(ms, hike); }, "btn btn-primary")));
  }
}
