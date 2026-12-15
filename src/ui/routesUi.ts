// "המסלולים שלי" screen, GPX import (family settings) and navigation mode.
import type { GeoJSONSource } from "maplibre-gl";
import { DEBUG } from "../config";
import { estimateMinutes, formatDistance, formatDuration } from "../geo";
import { NavTracker, walkPoints } from "../navTracker";
import { deleteRoute, listRoutes, parseGpx, parseGpxWaypoints, saveRoute, updateRoute, type Route } from "../routes";
import { climbAhead, profileOf, type Profile } from "../elevation";
import { profileChart } from "./profileChart";
import { BackgroundGeolocation, ensureNotifications, isNative, notify } from "../native";
import { addPoint } from "../points";
import { loadSettings } from "../settings";
import { button, h, ICONS, openScreen, svg, toast } from "./dom";
import type { MapScreen } from "./mapScreen";
import { planRouteScreen } from "./planUi";
import { openPlaceSearch } from "./searchUi";
import { getApiKey } from "../assistant/key";

let navigating = false;
export const isNavigating = () => navigating;

function routeFacts(r: Route): HTMLElement[] {
  const pace = loadSettings().paceKmh;
  const minutes = estimateMinutes(r.lengthM, r.ascentM ?? 0, pace);
  return [
    h("p", { class: "number" }, `אורך המסלול: ${formatDistance(r.lengthM)}`),
    h("p", { class: "note" }, "נמדד לאורך המסלול."),
    r.ascentM != null ? h("p", {}, `סך העלייה: ${r.ascentM} מטר`) : null,
    h("p", { class: "number" }, `זמן משוער: ${formatDuration(minutes)}`),
    h("p", { class: "note" }, `לפי קצב של ${pace} קמ״ש${r.ascentM != null ? " ועוד 10 דקות לכל 100 מטר עלייה" : ""}.`),
  ].filter(Boolean) as HTMLElement[];
}

function showOnMap(ms: MapScreen, r: Route) {
  ms.setRoute(r.coords);
  const xs = r.coords.map((c) => c[0]), ys = r.coords.map((c) => c[1]);
  ms.map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 50, maxZoom: 16 });
}

export async function openRoutes(ms: MapScreen): Promise<void> {
  const routes = await listRoutes();
  const body: Node[] = [
    button(ICONS.howFar, "תכנן מסלול חדש", () => { screen.close(); planRouteScreen(ms); }, "btn btn-primary"),
    h("p", { class: "note" }, "לוחצים על המקום שממנו יוצאים ועל המקום שאליו רוצים להגיע, והמפה מציעה מסלול בשבילים. עובד גם בלי אינטרנט."),
    button(ICONS.gps, "חפש מקום", () => { screen.close(); openPlaceSearch(ms); }, "btn btn-primary"),
    h("p", { class: "note" }, "כותבים שם של מקום, ומקבלים מסלול אליו מהמקום שלך. עובד גם בלי אינטרנט."),
    button(ICONS.routes, "טיולים מוכנים", () => { screen.close(); void import("./hikesUi").then((m) => m.openHikes(ms)); }, "btn btn-primary"),
    h("p", { class: "note" }, "שבילים מסומנים קרובים, עם אורך ותיאור. בוחרים אחד ויוצאים לדרך."),
  ];
  // Grandpa's own Claude app (free on his subscription): its answer has a link
  // that opens the route here (linkOpen.ts). On Android the WebView hands the
  // external address to the system, which opens the Claude app.
  const project = loadSettings().claudeProjectUrl;
  if (project) {
    body.push(
      h("a", { href: project, target: "_blank", rel: "noopener", class: "btn btn-primary" },
        svg(ICONS.sms), h("span", { class: "label" }, "בקש מסלול מ-Claude")),
      h("p", { class: "note" }, "נפתח Claude. כותבים מה רוצים, ולוחצים על הקישור שבתשובה. צריך אינטרנט. אם נפתח דפדפן: פותחים את אפליקציית Claude ובוחרים בפרויקט 'מסלולים במפה'."));
  }
  if (getApiKey()) {
    body.push(
      button(ICONS.sms, "בקש מסלול במילים", () => {
        screen.close();
        void import("./assistantUi").then((m) => m.openAssistant(ms));
      }, "btn"),
      h("p", { class: "note" }, "כותבים מה רוצים, והעוזר מציע מסלול. צריך אינטרנט."));
  }
  if (!routes.length) {
    body.push(
      h("p", { class: "big" }, "עוד אין כאן מסלולים שמורים."),
      h("p", {}, "אפשר לתכנן מסלול חדש. בן משפחה יכול גם להוסיף מסלול: עזרה ← הגדרות למשפחה ← הוסף מסלול מקובץ."));
  }
  const screen = openScreen("המסלולים שלי", body);
  for (const r of routes) {
    const facts = h("div", {}, ...routeFacts(r));
    const chart = h("div", {});
    screen.el.querySelector(".screen-body")!.append(h("article", { class: "route-card" },
      h("h2", {}, r.name),
      facts, chart,
      h("div", { class: "row" },
        button(ICONS.map, "הראה במפה", () => { screen.close(); showOnMap(ms, r); }, "btn"),
        button(ICONS.go, "צא לדרך", () => { screen.close(); void startNavigation(ms, r); }, "btn btn-primary"))));
    // Climb from the elevation data when the route (or its GPX) has none.
    if (ms.heights) {
      void profileOf(ms.heights, r.coords).then((p) => {
        if (!p) return;
        if (r.ascentM == null) {
          r.ascentM = p.up;
          void updateRoute(r);
          facts.replaceChildren(...routeFacts(r));
        }
        chart.replaceChildren(profileChart(p).el);
      });
    }
  }
}

/** Section inside family settings: import and delete routes. */
export function routesSection(): HTMLElement {
  const list = h("div", { class: "col" });
  const status = h("p", { "aria-live": "polite" }, "");
  const input = h("input", { type: "file", accept: ".gpx,application/gpx+xml,application/xml,text/xml", id: "gpx-input" });
  const render = async () => {
    list.replaceChildren();
    for (const r of await listRoutes()) {
      list.append(h("div", { class: "route-row" },
        h("span", {}, `${r.name} · ${formatDistance(r.lengthM)} לאורך המסלול`),
        button(ICONS.trash, "מחק", async () => { await deleteRoute(r.id); void render(); }, "btn btn-small")));
    }
  };
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    const done: string[] = [];
    try {
      const r = parseGpx(text, file.name);
      await saveRoute(r);
      done.push(`✓ המסלול "${r.name}" נשמר (${formatDistance(r.lengthM)} לאורך המסלול).`);
    } catch {
      // no track: maybe only waypoints
    }
    const wpts = parseGpxWaypoints(text);
    for (const w of wpts) await addPoint(w);
    if (wpts.length) done.push(`✓ נוספו ${wpts.length} נקודות ל"הנקודות שלי".`);
    status.textContent = done.length ? done.join(" ") : "הקובץ לא נקרא. צריך קובץ GPX שיש בו מסלול או נקודות.";
    input.value = "";
    void render();
  });
  void render();
  return h("div", { class: "col" },
    h("label", { class: "field" }, h("span", {}, "הוסף מסלול מקובץ GPX"), input),
    status, list);
}

async function requestWakeLock(): Promise<WakeLockSentinel | null> {
  try {
    return await navigator.wakeLock.request("screen");
  } catch {
    return null;
  }
}

export async function startNavigation(ms: MapScreen, r: Route): Promise<void> {
  const s = loadSettings();
  const tracker = new NavTracker(r.coords, {
    offRouteMeters: s.offRouteMeters,
    offRouteSeconds: s.offRouteSeconds,
    maxAccuracyM: 30,
    arriveMeters: 30,
  });
  ms.cancelModes(); // e.g. "כמה רחוק?" left on: its taps and card would cover the bar
  navigating = true;
  ms.setRoute(r.coords);
  // Remaining time includes the climb still ahead (8.6), when heights exist.
  let prof: Profile | null = null;
  if (ms.heights) void profileOf(ms.heights, r.coords).then((p) => { prof = p; });

  // Web app: the screen stays on while navigating (5.1). Android app: the
  // screen may turn off, but only once background tracking really started and
  // alerts can reach Grandpa as notifications; otherwise keep it on.
  const native = isNative() && !DEBUG;
  const notifOk = native ? await ensureNotifications().catch(() => false) : false;
  const bgOk = native ? await ms.locator.startBackground() : false;
  const screenMayTurnOff = bgOk && notifOk;
  let lock = screenMayTurnOff ? null : await requestWakeLock();
  const onVisible = async () => {
    if (!screenMayTurnOff && document.visibilityState === "visible" && navigating && (!lock || lock.released)) lock = await requestWakeLock();
  };
  document.addEventListener("visibilitychange", onVisible);

  const remaining = h("p", { class: "nav-big" }, `נשארו ${formatDistance(tracker.totalM)}`);
  const walked = h("p", { class: "nav-mid" }, "הלכת 0 מטר");
  const alertBox = h("div", { class: "nav-alert", hidden: true });
  const finishBtn = button(ICONS.stop, "סיים", () => finish(), "btn btn-finish btn-small");
  // A narrow bar at the bottom; the rest of the screen is map (and "חירום").
  // "כפתורים" shows only the zoom buttons and "איפה אני?": no planning
  // during a walk, so no second navigation by mistake. All buttons in one
  // row under the texts, so the bar stays low on a small phone.
  const whereBtn = button(ICONS.whereAmI, "איפה אני?", () => void ms.whereAmI(), "btn btn-small");
  whereBtn.hidden = true;
  const toggle = button(ICONS.legend, "כפתורים", () => {
    whereBtn.hidden = !whereBtn.hidden;
    ms.setZoomButtons(!whereBtn.hidden);
  }, "btn btn-small");
  const panel = h("div", { class: "nav-panel nav-bottom" }, alertBox,
    h("div", { class: "nav-texts" }, remaining, walked),
    h("div", { class: "nav-actions" }, toggle, whereBtn, finishBtn));
  ms.setFullMap(true);
  ms.setBottom(panel);
  if (screenMayTurnOff) toast("אפשר לכבות את המסך. המפה תמשיך לעקוב, ותתריע ברטט אם יוצאים מהמסלול.", 8000);
  else if (bgOk && !notifOk) toast("ההתראות כבויות, ולכן המסך יישאר דולק. כדי לכבות אותו בניווט, אשרו התראות לאפליקציה בהגדרות הטלפון.", 10000, "toast-warn");
  else if (!lock) toast("שימו לב: המסך עלול לכבות. כדאי להגדיל את זמן כיבוי המסך בהגדרות הטלפון.", 8000, "toast-warn");

  // Location refused during navigation: say so, with a way to fix it.
  const onDenied = () => {
    alertBox.hidden = false;
    alertBox.replaceChildren(
      h("strong", {}, "אין הרשאה למיקום"),
      h("span", {}, "בלי מיקום הניווט לא עובד."),
      button(ICONS.settings, "פתח הגדרות", () => void BackgroundGeolocation.openSettings(), "btn btn-small"));
  };
  window.addEventListener("saba-location-denied", onDenied);

  // Follow Grandpa, unless he moved the map himself in the last 20 s.
  let userMovedAt = 0;
  let zoomSet = false; // zoom in once; after that Grandpa's zoom stays
  const onDrag = () => { userMovedAt = Date.now(); };
  ms.map.on("dragstart", onDrag);

  const update = (f: { lon: number; lat: number; accuracy: number; time: number }) => {
    const st = tracker.update(f);
    const minutes = estimateMinutes(st.remainingM, prof ? climbAhead(prof, st.walkedM) : 0, s.paceKmh);
    remaining.textContent = st.arrived ? "הגעת לסוף המסלול" : `נשארו ${formatDistance(st.remainingM)} · ${formatDuration(minutes)}`;
    walked.textContent = `הלכת ${formatDistance(st.walkedM)}`;
    walked.hidden = !!(st.offRoute && !st.arrived); // room for the alert
    if (st.offRoute && !st.arrived) {
      alertBox.hidden = false;
      alertBox.replaceChildren(
        h("strong", {}, "יצאת מהמסלול"),
        svg(`<svg viewBox="0 0 40 40" width="56" height="56"><g transform="rotate(${st.offRoute.bearing.toFixed(0)} 20 20)"><path d="M20 3 L30 22 L22 19 L22 37 L18 37 L18 19 L10 22 Z" fill="#fff"/></g></svg>`, "dir-arrow"),
        h("span", {}, `המסלול במרחק ${formatDistance(st.offRoute.distanceM)} בקו אווירי, לכיוון החץ`));
      const src = ms.map.getSource("measure") as GeoJSONSource | undefined;
      src?.setData({ type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[f.lon, f.lat], st.offRoute.toPoint] } }] });
    } else {
      alertBox.hidden = true;
      (ms.map.getSource("measure") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: [] });
    }
    if (st.alertNow) {
      navigator.vibrate?.([400, 200, 400]);
      if (bgOk && document.visibilityState === "hidden") {
        void notify(st.arrived ? "הגעת לסוף המסלול" : "יצאת מהמסלול",
          st.arrived ? "כל הכבוד!" : `המסלול במרחק ${formatDistance(st.offRoute?.distanceM ?? 0)} בקו אווירי. פתח את המפה כדי לראות לאן.`).catch(() => undefined);
      }
    }
    if (st.arrived) panel.classList.add("arrived");
    // Not while the map moves (a zoom button, two fingers): that would cut it.
    if (Date.now() - userMovedAt > 20_000 && !ms.map.isMoving()) {
      ms.map.easeTo({ center: [f.lon, f.lat], ...(zoomSet ? {} : { zoom: Math.max(ms.map.getZoom(), 15) }), duration: 500 });
      zoomSet = true;
    }
  };
  const off = ms.locator.onFix(update);

  let simTimer: number | null = null;
  if (DEBUG) {
    panel.append(button(ICONS.go, "הליכה מדומה", () => {
      // Replays the route quickly, with a detour in the middle to test the alert.
      const pts = walkPoints(r.coords, 15);
      let i = 0, t = Date.now();
      simTimer = window.setInterval(() => {
        if (i >= pts.length) { if (simTimer) clearInterval(simTimer); return; }
        let [lon, lat] = pts[i];
        const detour = i > pts.length * 0.4 && i < pts.length * 0.4 + 12;
        if (detour) lon += 0.0009;
        t += 5000;
        ms.locator.simulate({ lon, lat, accuracy: 8, speed: 1.2, gpsHeading: null, time: t });
        i++;
      }, 250);
    }, "btn btn-small debug-walk"));
  } else if (!bgOk) {
    void ms.locator.start();
  }
  if (ms.locator.fix) update(ms.locator.fix);

  function finish() {
    navigating = false;
    off();
    if (simTimer) clearInterval(simTimer);
    ms.locator.endSimulation();
    void ms.locator.stopBackground();
    window.removeEventListener("saba-location-denied", onDenied);
    ms.map.off("dragstart", onDrag);
    document.removeEventListener("visibilitychange", onVisible);
    void lock?.release().catch(() => undefined);
    ms.setBottom(null);
    ms.setFullMap(false);
    ms.setRoute(null);
    (ms.map.getSource("measure") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: [] });
  }
}
