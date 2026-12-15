// "חפש מקום": Grandpa types a place name, picks it from a short list, and gets
// a route to it from where he is. Free and offline: the list of places is on
// the phone (places-index.json) together with My points.
import { formatDistance, type LonLat } from "../geo";
import { listPoints } from "../points";
import { searchPlaces, type Match, type Place } from "../placesSearch";
import { h, openScreen, toast } from "./dom";
import type { MapScreen } from "./mapScreen";
import { planRouteScreen, showPlanned } from "./planUi";

let placesCache: Promise<Place[]> | null = null;

/** The place list on the phone, read once (also used for route links). */
export function loadPlaces(ms: MapScreen): Promise<Place[]> {
  return (placesCache ??= (async () => {
    const f = ms.files.get("places");
    return f ? (JSON.parse(await f.text()) as Place[]) : [];
  })());
}

export function openPlaceSearch(ms: MapScreen): void {
  void ms.router?.load().catch(() => undefined);
  void ms.locator.start();
  const input = h("input", { type: "search", class: "prompt-input", id: "place-search", dir: "rtl",
    placeholder: "למשל: עין חרוד", "aria-label": "שם המקום", autocomplete: "off" });
  const results = h("div", { class: "col", "aria-live": "polite" });
  const note = h("p", { class: "note" }, "כתבו שם של מקום: מעיין, יישוב, פסגה, תצפית, שמורה, נחל או נקודה שלי.");
  const screen = openScreen("חפש מקום", [
    h("label", { class: "field" }, h("span", {}, "לאן רוצים להגיע?"), input),
    note, results,
  ]);

  let timer = 0;
  const run = async () => {
    const fix = ms.locator.fix;
    const me: LonLat | null = fix ? [fix.lon, fix.lat] : null;
    const pts = (await listPoints()).map((p) => [p.name, "my_point", p.lon, p.lat, ""] as Place);
    const found = searchPlaces([...pts, ...(await loadPlaces(ms))], input.value, me, 8);
    results.replaceChildren(...found.map((m) => h("button", {
      type: "button", class: "btn btn-choice place-result",
      onclick: () => { screen.close(); void routeTo(ms, m); },
    }, h("span", { class: "label" },
      `${m.name} · ${m.kindHe}${m.distanceM !== null ? ` · ${formatDistance(m.distanceM)} בקו אווירי` : ""}`))));
    if (input.value.trim() && !found.length) {
      results.replaceChildren(h("p", { class: "big" }, "לא נמצא מקום בשם הזה. נסו לכתוב רק חלק מהשם."));
    }
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void run(), 200);
  });
  input.focus();
}

/** Route from Grandpa's position to the place; without a position, he taps
 *  the start on the map. */
async function routeTo(ms: MapScreen, m: Match): Promise<void> {
  const end: LonLat = [m.lon, m.lat];
  const fix = ms.locator.fix;
  if (!ms.router || !fix) {
    ms.map.easeTo({ center: end, zoom: Math.max(ms.map.getZoom(), 13) });
    planRouteScreen(ms, { end, name: m.name });
    return;
  }
  toast(`מחשב מסלול אל ${m.name}...`, 3000);
  const r = await ms.router.route([[fix.lon, fix.lat], end]);
  if (!r.ok) {
    ms.map.easeTo({ center: end, zoom: Math.max(ms.map.getZoom(), 13) });
    toast(r.reason === "far"
      ? (r.index === 0 ? "המקום שלך רחוק מכל שביל או דרך במפה. לחצו במפה על מקום היציאה." : `${m.name} רחוק מכל שביל או דרך במפה.`)
      : `אין דרך שמחברת אליך את ${m.name} בשבילים שבמפה. לחצו במפה על מקום יציאה אחר.`, 9000, "toast-warn");
    if (r.reason !== "far" || r.index === 0) planRouteScreen(ms, { end, name: m.name });
    return;
  }
  showPlanned(ms, r.coords, r.lengthM, r.byClass, r.snapM,
    { title: `מסלול אל ${m.name}`, waypoints: [[fix.lon, fix.lat], end], at: r.at });
}

