// "תכנן מסלול חדש": Grandpa taps a start (or uses his position) and an end,
// and the app plans a route along the ways on the map. Works offline.
import type { GeoJSONSource } from "maplibre-gl";
import type { Feature } from "geojson";
import { estimateMinutes, formatDistance, formatDuration, type LonLat } from "../geo";
import { MARKED } from "../routing/graph";
import { saveRoute, type Route } from "../routes";
import { loadSettings } from "../settings";
import { fetchManifest } from "../storage/data";
import { button, closeSheet, h, ICONS, openSheet, toast } from "./dom";
import type { MapScreen } from "./mapScreen";
import { startNavigation } from "./routesUi";
import { showDownload } from "./screens";
import { profileOf } from "../elevation";
import { profileChart } from "./profileChart";

/** Dots on the map for chosen points (also a point a route link could not reach). */
export function setMarkers(ms: MapScreen, pts: LonLat[]) {
  const features: Feature[] = pts.map((p) => ({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: p } }));
  (ms.map.getSource("measure") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features });
}

/** When the walking network is missing (older map data), offer to get it. */
async function offerNetworkDownload(): Promise<void> {
  const m = await fetchManifest();
  if (!m || !m.files.some((f) => f.role === "routing")) {
    toast("כדי לתכנן מסלולים צריך עדכון למפה. התחברו לאינטרנט ונסו שוב.", 8000, "toast-warn");
    return;
  }
  if (await showDownload(m, true)) location.reload();
}

/** Plan by tapping. With `to`, the end is already chosen (place search): only
 *  the start is asked for. */
export function planRouteScreen(ms: MapScreen, to?: { end: LonLat; name: string }): void {
  closeSheet();
  if (!ms.router) {
    void offerNetworkDownload();
    return;
  }
  void ms.router.load().catch(() => undefined); // start loading while Grandpa taps
  const points: LonLat[] = [];
  const text = h("p", { class: "big" }, to ? `מסלול אל ${to.name}: לחצו על המקום שממנו יוצאים` : "לחצו על המקום שממנו יוצאים");
  const fromMe = button(ICONS.whereAmI, "מהמקום שלי", () => {
    if (!ms.locator.fix) {
      toast("עדיין לא נמצא מיקום. לחצו על המקום במפה.", 5000, "toast-warn");
      return;
    }
    add([ms.locator.fix.lon, ms.locator.fix.lat]);
  }, "btn");
  fromMe.hidden = !ms.locator.fix;
  const panel = h("div", { class: "howfar-banner plan-banner" }, text,
    h("div", { class: "row" }, fromMe, button(ICONS.close, "ביטול", () => end(), "btn")));
  ms.setTopPanel(panel);
  ms.setClickHandler((p) => add(p));

  function end() {
    ms.setClickHandler(null);
    ms.setTopPanel(null);
    setMarkers(ms, []);
  }

  function add(p: LonLat) {
    points.push(p);
    if (to && points.length === 1) points.push(to.end);
    setMarkers(ms, points);
    if (points.length === 1) {
      text.textContent = "עכשיו לחצו על המקום שאליו רוצים להגיע";
      fromMe.hidden = true;
    } else {
      void compute();
    }
  }

  async function compute() {
    ms.setClickHandler(null);
    text.textContent = "מחשב מסלול...";
    let result;
    try {
      result = await ms.router!.route(points);
    } catch {
      text.textContent = "לא הצלחתי לטעון את מפת השבילים. נסו שוב.";
      points.length = 0;
      ms.setClickHandler((p) => add(p));
      return;
    }
    if (!result.ok) {
      const which = result.index === 0 ? "נקודת היציאה" : "הנקודה שבחרתם";
      text.textContent = result.reason === "far"
        ? `${which} רחוקה מכל שביל או דרך במפה. לחצו על מקום קרוב יותר לשביל.`
        : "אין דרך שמחברת בין שתי הנקודות בשבילים שבמפה. בחרו נקודה אחרת.";
      points.splice(to ? 0 : result.index); // keep the points before the bad one
      setMarkers(ms, to ? [to.end] : points);
      ms.setClickHandler((p) => add(p));
      return;
    }
    end();
    showPlanned(ms, result.coords, result.lengthM, result.byClass, result.snapM,
      to ? { title: `מסלול אל ${to.name}` } : {});
  }
  if (to) setMarkers(ms, [to.end]);
}

/** Show a planned route on the map with its card (also used by the assistant). */
export function showPlanned(
  ms: MapScreen, coords: LonLat[], lengthM: number, byClass: number[], snapM: number[],
  opts: { title?: string; explanation?: string; outAndBack?: boolean } = {},
): HTMLElement {
  closeSheet(); // first: the old card's close handler clears the route
  ms.setRoute(coords);
  const xs = coords.map((c) => c[0]), ys = coords.map((c) => c[1]);
  // Fit the route into the part of the map the card does not cover.
  const fit = (sheetEl: HTMLElement) => {
    const mapRect = ms.map.getContainer().getBoundingClientRect();
    const covered = Math.max(0, mapRect.bottom - sheetEl.getBoundingClientRect().top);
    const bottom = Math.min(covered + 20, Math.max(0, mapRect.height - 140));
    ms.map.fitBounds(
      [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]],
      { padding: { top: 30, left: 30, right: 30, bottom }, maxZoom: 16, duration: 600 });
  };
  const pace = loadSettings().paceKmh;
  const markedPct = Math.round((100 * (byClass[MARKED] ?? 0)) / Math.max(1, lengthM));
  const route: Route = {
    id: `planned-${Date.now()}`,
    name: opts.title ?? `מסלול מתאריך ${new Date().toLocaleDateString("he-IL")}`,
    coords, lengthM, ascentM: null, created: Date.now(),
  };
  const notes: HTMLElement[] = [];
  if (snapM[0] > 50) notes.push(h("p", { class: "note" }, `נקודת היציאה נמצאת ${formatDistance(snapM[0])} בקו אווירי מהשביל הקרוב.`));
  if (snapM[snapM.length - 1] > 50) notes.push(h("p", { class: "note" }, `היעד נמצא ${formatDistance(snapM[snapM.length - 1])} בקו אווירי מהשביל הקרוב.`));
  const saveBtn = button(ICONS.check, "שמור במסלולים שלי", async () => {
    await saveRoute({ name: route.name, coords, lengthM, ascentM: route.ascentM });
    saveBtn.disabled = true;
    saveBtn.querySelector(".label")!.textContent = "✓ נשמר";
  }, "btn");
  const marked = markedPct >= 50
    ? `רוב המסלול (${markedPct}%) על שבילים מסומנים.`
    : `רק ${markedPct}% על שבילים מסומנים.`;
  const timeLine = h("p", { class: "big" }, `זמן משוער: ${formatDuration(estimateMinutes(lengthM, 0, pace))}. ${marked}`);
  const climbNote = h("p", { class: "note" }, ms.heights ? "מחשב עליות..." : "הזמן לא כולל עליות. בעלייה ייקח יותר.");
  const chartHost = h("div", {});
  const sheet = openSheet([
    h("h2", {}, opts.title ?? "המסלול שתכננת"),
    opts.explanation ? h("p", {}, opts.explanation) : null,
    h("p", { class: "number" }, `אורך: ${formatDistance(lengthM)} לאורך המסלול`),
    timeLine,
    climbNote,
    chartHost,
    ...notes,
    button(ICONS.go, "צא לדרך", () => { closeSheet(); void startNavigation(ms, route); }, "btn btn-primary"),
    h("div", { class: "row" },
      opts.outAndBack ? null : button(ICONS.routes, "הלוך וחזור באותה דרך", () => {
        const back = [...coords].reverse();
        showPlanned(ms, [...coords, ...back.slice(1)], lengthM * 2, byClass.map((m) => m * 2), snapM,
          { title: `${opts.title ?? "המסלול"} (הלוך וחזור)`, explanation: opts.explanation, outAndBack: true });
      }, "btn btn-small"),
      saveBtn),
  ].filter(Boolean) as Node[], { onClose: () => ms.setRoute(null) });
  sheet.el.classList.add("sheet-compact");
  saveBtn.classList.add("btn-small");
  requestAnimationFrame(() => fit(sheet.el));
  // Climb and the elevation profile (CLAUDE.md 6.4, 8.6), when the data is here.
  if (ms.heights) {
    void profileOf(ms.heights, coords).then((p) => {
      // The card may be gone (closed, or a new route came): don't move the map back.
      if (!sheet.el.isConnected) return;
      if (!p) {
        climbNote.textContent = "אין נתוני גובה לאזור הזה. הזמן לא כולל עליות.";
        return;
      }
      route.ascentM = p.up;
      timeLine.textContent = `זמן משוער: ${formatDuration(estimateMinutes(lengthM, p.up, pace))}. ${marked}`;
      climbNote.textContent = `עלייה מצטברת: ${p.up} מטר. ירידה מצטברת: ${p.down} מטר. הזמן כולל את העליות.`;
      chartHost.replaceChildren(profileChart(p).el);
      requestAnimationFrame(() => fit(sheet.el));
    });
  }
  return sheet.el;
}
