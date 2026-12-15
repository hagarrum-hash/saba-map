// "תכנן מסלול חדש": Grandpa taps a start (or uses his position) and an end,
// and the app plans a route along the ways on the map. Works offline.
import type { GeoJSONSource } from "maplibre-gl";
import type { Feature } from "geojson";
import { closesLoop, estimateMinutes, formatDistance, formatDuration, type LonLat } from "../geo";
import { MARKED } from "../routing/graph";
import { saveRoute, type Route } from "../routes";
import { loadSettings } from "../settings";
import { fetchManifest } from "../storage/data";
import { button, closeSheet, h, ICONS, openSheet, toast } from "./dom";
import type { MapScreen } from "./mapScreen";
import { isNavigating, startNavigation } from "./routesUi";
import { showDownload } from "./screens";
import { profileOf } from "../elevation";
import { profileChart } from "./profileChart";
import { editWaypoints, insertVia } from "../routeEdit";
import { pointsAlong } from "../alongRoute";
import { POI_TYPES, type PoiKind } from "../legend";
import { loadPoiIndex, sourceLine } from "./poiIndex";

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
      to ? { title: `מסלול אל ${to.name}`, waypoints: [...points], at: result.at } : { waypoints: [...points], at: result.at });
  }
  if (to) setMarkers(ms, [to.end]);
}

/** At most this many points in a route (also Claude's links). */
const MAX_POINTS = 8;

interface PlannedOptions {
  title?: string;
  explanation?: string;
  outAndBack?: boolean;
  /** The points the route goes through, when known: the card can then add
   *  more, and a drag of the line keeps them. Out and back: the way out's. */
  waypoints?: LonLat[];
  /** Where the route planner put each waypoint in the (outward) coords. */
  at?: number[];
  /** Ends where it started: no "הלוך וחזור" and no more points. */
  loop?: boolean;
  /** Where the explanation's text comes from (a ready hike's Wikipedia text). */
  credit?: string;
  /** A line about where the route starts (a ready hike). */
  start?: string;
  /** Mark the start on the map with a dot (a ready hike: its start is not a tap). */
  startMark?: boolean;
  /** The route before the last drag of its line: "בטל שינוי" shows it again. */
  previous?: Planned & { opts: PlannedOptions };
  /** Open straight in full screen (a drag made there). Never passed on. */
  startFull?: boolean;
}

interface Planned { coords: LonLat[]; lengthM: number; byClass: number[]; snapM: number[]; at?: number[] }

/** Show a planned route on the map with its card (also used by the assistant). */
export function showPlanned(
  ms: MapScreen, coords: LonLat[], lengthM: number, byClass: number[], snapM: number[],
  opts: PlannedOptions = {},
): HTMLElement | null {
  // A late answer (the assistant) must not open a card over the navigation.
  if (isNavigating()) {
    toast("הגיע מסלול חדש. הוא לא יוצג באמצע ניווט. אפשר לבקש אותו שוב אחרי 'סיים'.", 10000, "toast-warn");
    return null;
  }
  ms.setBottom(null); // an older route's full screen ends
  ms.setFullMap(false);
  closeSheet(); // first: the old card's close handler clears the route
  ms.setRoute(coords);
  const xs = coords.map((c) => c[0]), ys = coords.map((c) => c[1]);
  // Fit the route into the part of the map the card does not cover.
  const fit = (sheetEl: HTMLElement) => {
    if (!sheetEl.isConnected) return; // full screen fits the map itself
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
  // "בדרך תעברו ליד": the named points within 100 m of the route.
  const alongHost = h("div", { class: "along" });
  // A name opens its text right in the card: a tap on the map would close it.
  void loadPoiIndex(ms).then((rows) => {
    if (!sheet.el.isConnected) return;
    const pts = pointsAlong(coords, rows);
    if (!pts.length) return;
    alongHost.replaceChildren(h("h3", {}, "בדרך תעברו ליד:"), h("ul", { class: "along-list" },
      ...pts.map((p) => {
        const type = POI_TYPES[p.kind as PoiKind];
        return h("li", {}, h("details", {},
          h("summary", {}, `${p.name} (${type?.labelHe ?? ""}) · אחרי ${formatDistance(p.alongM)} לאורך המסלול`),
          h("p", { class: "poi-text" }, p.text || type?.sentenceHe || ""),
          p.text ? h("p", { class: "note" }, sourceLine(p.source, p.article)) : null));
      })));
  });
  // Where this route is shown: its card, its full screen, or nowhere any more.
  let shown: "card" | "full" | "gone" = "card";
  const sheet = openSheet([
    h("h2", {}, opts.title ?? "המסלול שתכננת"),
    opts.start ? h("p", { class: "big" }, opts.start) : null,
    opts.explanation ? h("p", {}, opts.explanation) : null,
    opts.credit ? h("p", { class: "note" }, opts.credit) : null,
    opts.previous ? button(ICONS.back, "בטל שינוי", () => {
      const p = opts.previous!;
      showPlanned(ms, p.coords, p.lengthM, p.byClass, p.snapM, { ...p.opts, startFull: false });
    }, "btn btn-small") : null,
    h("p", { class: "number" }, `אורך: ${formatDistance(lengthM)} לאורך המסלול`),
    timeLine,
    climbNote,
    chartHost,
    alongHost,
    ...notes,
    ms.router ? h("p", { class: "note" }, "לשינוי המסלול: לחיצה ארוכה על הקו הצהוב, ואז גרירה.") : null,
    button(ICONS.go, "צא לדרך", () => { closeSheet(); void startNavigation(ms, route); }, "btn btn-primary"),
    button(ICONS.map, "הצג במסך מלא", () => fullView(), "btn"),
    // On its own line: three buttons in one row are too narrow for big text.
    opts.waypoints && !opts.outAndBack && !opts.loop && opts.waypoints.length < MAX_POINTS
      ? button(ICONS.plus, "הוסף עוד נקודה",
        () => addPoints(ms, opts.waypoints!, { coords, lengthM, byClass, snapM }, opts), "btn")
      : null,
    h("div", { class: "row" },
      opts.outAndBack || opts.loop ? null : button(ICONS.routes, "הלוך וחזור באותה דרך", () => {
        const back = [...coords].reverse();
        showPlanned(ms, [...coords, ...back.slice(1)], lengthM * 2, byClass.map((m) => m * 2), snapM,
          { title: `${opts.title ?? "המסלול"} (הלוך וחזור)`, explanation: opts.explanation, credit: opts.credit, outAndBack: true,
            waypoints: opts.waypoints, at: opts.at });
      }, "btn btn-small"),
      saveBtn),
  ].filter(Boolean) as Node[], {
    onClose: () => {
      ms.setRoute(null);
      ms.setRouteDrag(null);
      if (opts.startMark) setMarkers(ms, []);
      if (shown === "card") shown = "gone";
    },
  });
  if (opts.startMark) setMarkers(ms, [coords[0]]);
  sheet.el.classList.add("sheet-compact");

  /** Press, hold and drag the line: the route goes through the new place. */
  const onDrag = async (grab: LonLat, drop: LonLat) => {
    const { out, wps } = editWaypoints(coords, opts.waypoints, !!opts.outAndBack);
    const next = insertVia(out, wps, grab, drop, opts.waypoints ? opts.at : [0, out.length - 1]);
    if (next.length > MAX_POINTS) {
      toast(`אפשר עד ${MAX_POINTS} נקודות במסלול. המסלול לא השתנה.`, 7000, "toast-warn");
      return;
    }
    toast("מחשב את המסלול החדש...", 3000);
    const r = await ms.router!.route(next);
    if (shown === "gone" || isNavigating()) return; // closed, or another route came
    if (!r.ok) {
      toast(r.reason === "far"
        ? "המקום שגררתם אליו רחוק מכל שביל או דרך במפה. המסלול לא השתנה."
        : "אין דרך בשבילים שבמפה דרך המקום הזה. המסלול לא השתנה.", 8000, "toast-warn");
      return;
    }
    let c = r.coords, len = r.lengthM, bc = r.byClass;
    if (opts.outAndBack) { // the way back mirrors the new way out
      c = [...c, ...[...c].reverse().slice(1)];
      len *= 2;
      bc = bc.map((m) => m * 2);
    }
    showPlanned(ms, c, len, bc, r.snapM, {
      ...opts,
      waypoints: next,
      at: r.at,
      explanation: "המסלול שונה בגרירה.",
      credit: undefined, // the text it credited is gone
      loop: opts.loop || closesLoop(next),
      previous: { coords, lengthM, byClass, snapM, opts: { ...opts, startFull: false } },
      startFull: shown === "full",
    });
  };
  if (ms.router) ms.setRouteDrag(onDrag);

  /** Only the map and the route, with a narrow bar: "צא לדרך", "חזרה" to this
   *  card, "תפריט" to the regular screen (the route stays drawn). One finger
   *  moves the map, two fingers zoom. A route link ends it (cancelModes). */
  function fullView() {
    shown = "full";
    closeSheet(); // its close handler clears the route: draw it again
    ms.setRoute(coords);
    if (opts.startMark) setMarkers(ms, [coords[0]]);
    if (ms.router) ms.setRouteDrag(onDrag);
    ms.setFullMap(true);
    const endFull = () => {
      shown = "gone";
      ms.setRouteDrag(null);
      if (opts.startMark) setMarkers(ms, []);
      ms.setBottom(null);
      ms.setFullMap(false);
    };
    ms.setBottom(h("div", { class: "full-bar" },
      button(ICONS.go, "צא לדרך", () => { endFull(); void startNavigation(ms, route); }, "btn btn-primary btn-small"),
      button(ICONS.back, "חזרה", () => { endFull(); showPlanned(ms, coords, lengthM, byClass, snapM, { ...opts, startFull: false }); }, "btn btn-small"),
      button(ICONS.legend, "תפריט", () => endFull(), "btn btn-small")));
    ms.map.resize(); // the map just grew
    ms.map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]],
      { padding: 40, maxZoom: 16, duration: 600 });
  }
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
  if (opts.startFull) fullView();
  return sheet.el;
}

/** "הוסף עוד נקודה": each tap re-plans the route through all the points, so it
 *  grows on the map; "חזור להתחלה" closes a loop. Only points added here can
 *  be undone. A route link or a cancel ends this mode (ms.cancelModes). */
function addPoints(ms: MapScreen, start: LonLat[], first: Planned, orig: PlannedOptions): void {
  closeSheet(); // its close handler clears the route: show() draws it again
  const stack: { points: LonLat[]; route: Planned }[] = [{ points: [...start], route: first }];
  const top = () => stack[stack.length - 1];
  const text = h("p", { class: "big" }, "לחצו על הנקודה הבאה");
  const soFar = h("p", { class: "note" }, "");
  let busy = false; // a point is being planned: the buttons and the map wait
  const home = button(ICONS.routes, "חזור להתחלה", () => void extend(top().points[0], true), "btn btn-small");
  const undo = button(ICONS.back, "בטל נקודה אחרונה", () => {
    if (busy) return;
    stack.pop();
    show();
  }, "btn btn-small");
  const done = button(ICONS.check, "סיום", () => finish(), "btn btn-primary btn-small");
  const banner = h("div", { class: "howfar-banner plan-banner add-banner" }, text, soFar,
    h("div", { class: "row" }, home, undo, done));
  ms.setTopPanel(banner);
  show();

  function show() {
    const { points, route } = top();
    ms.setRoute(route.coords);
    setMarkers(ms, points);
    text.textContent = "לחצו על הנקודה הבאה";
    soFar.textContent = `עד עכשיו: ${formatDistance(route.lengthM)} לאורך המסלול`;
    undo.hidden = stack.length <= 1;
    ms.setClickHandler((p) => void extend(p, false));
  }

  async function extend(p: LonLat, closing: boolean) {
    if (busy) return;
    const points = [...top().points, p];
    // Closing the loop repeats the start, so it may go one past the limit.
    if (!closing && points.length > MAX_POINTS) {
      text.textContent = `אפשר עד ${MAX_POINTS} נקודות. לחצו על "סיום" או "חזור להתחלה".`;
      return;
    }
    busy = true;
    home.disabled = undo.disabled = true;
    ms.setClickHandler(() => undefined); // taps wait (and don't open trail cards)
    text.textContent = "מחשב מסלול...";
    let r;
    try {
      r = await ms.router!.route(points);
    } catch {
      r = null;
    }
    busy = false;
    home.disabled = undo.disabled = false;
    if (!banner.isConnected) return; // ended meanwhile (a route link, navigation)
    if (!r || !r.ok) {
      text.textContent = !r ? "לא הצלחתי לטעון את מפת השבילים. נסו שוב."
        : r.reason === "far" ? "הנקודה רחוקה מכל שביל או דרך במפה. לחצו קרוב יותר לשביל."
        : "אין דרך בשבילים שבמפה אל הנקודה הזו. בחרו נקודה אחרת.";
      ms.setClickHandler((q) => void extend(q, false));
      return;
    }
    stack.push({ points, route: { coords: r.coords, lengthM: r.lengthM, byClass: r.byClass, snapM: r.snapM, at: r.at } });
    if (closing) finish();
    else show();
  }

  function finish() {
    const { points, route } = top();
    ms.setClickHandler(null);
    ms.setTopPanel(null);
    setMarkers(ms, []);
    const loop = closesLoop(points);
    // Nothing added: the card as it was. Otherwise the route changed, so the
    // old title and explanation (a place, Claude's stops) no longer fit.
    const opts: PlannedOptions = stack.length === 1 ? orig
      : { title: loop ? "מסלול מעגלי" : undefined, waypoints: points, at: route.at, loop };
    showPlanned(ms, route.coords, route.lengthM, route.byClass, route.snapM, opts);
  }
}
