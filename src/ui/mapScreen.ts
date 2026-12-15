// The main screen (CLAUDE.md 8.2): top bar, map, zoom buttons, legend strip,
// four buttons and the emergency button.
import { Map as MapLibreMap, addProtocol, setWorkerUrl, type GeoJSONSource, type Map as MlMap, type MapMouseEvent, type PointLike } from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { FileSource, PMTiles, Protocol } from "pmtiles";
import type { Feature, FeatureCollection } from "geojson";
import { POOR_ACCURACY_M } from "../config";
import {
  airDistanceM, bearingDeg, compassWord, estimateMinutes, formatDistance, formatDuration, type LonLat,
} from "../geo";
import { INT_TRAIL, POI_ORDER, TRAIL_COLORS, type TrailColorKey } from "../legend";
import { Locator, MeMarker } from "../location";
import { buildStyle } from "../mapStyle";
import { mountScaleBar } from "../scale";
import { loadSettings } from "../settings";
import type { Installed, Role } from "../storage/data";
import { pathAlongLines } from "../trailPath";
import { Router } from "../routing/router";
import { decodeTerrarium, Heights } from "../elevation";
import { button, closeSheet, h, ICONS, openSheet, svg, toast } from "./dom";
import { openEmergency } from "./emergency";
import { appReadyOffline } from "./screens";
import { legendStrip, northArrowSvg, openLegend, poiIconSvg, trailSwatch } from "./legendScreen";

export interface TrailRecord {
  id: number;
  name: string;
  name_en: string;
  color: string;
  is_int: number;
  ref: string;
  network: string;
  bbox: [number, number, number, number];
  length_km: number;
  parent?: number;
}

export interface MapScreen {
  map: MlMap;
  locator: Locator;
  me: MeMarker;
  trails: Map<number, TrailRecord>;
  setBottom: (el: HTMLElement | null) => void;
  setRoute: (coords: LonLat[] | null) => void;
  /** Top panel used by navigation mode; null removes it. */
  setTopPanel: (el: HTMLElement | null) => void;
  /** While set, a tap on the map goes here (route planning, adding a point). */
  setClickHandler: (fn: ((p: LonLat) => void) | null) => void;
  /** Ends route planning, adding a point, "כמה רחוק?" and the full-screen
   *  route. Not for navigation: check isNavigating() first. */
  cancelModes: () => void;
  /** Only the map (and the top bar with "חירום"): no zoom buttons, legend or
   *  main buttons. Used by the full-screen route and by navigation. */
  setFullMap: (on: boolean) => void;
  /** While set, pressing and holding the route line for half a second lifts
   *  it; where it is let go, `fn` gets the grabbed and the dropped place.
   *  A plain drag still just moves the map. */
  setRouteDrag: (fn: ((grab: LonLat, drop: LonLat) => void) | null) => void;
  /** In full map: show the zoom buttons anyway (navigation's "כפתורים"). */
  setZoomButtons: (on: boolean) => void;
  /** "איפה אני?": center on Grandpa's position. */
  whereAmI: () => Promise<void>;
  /** Route planner, when the walking network is on the phone. */
  router: Router | null;
  /** Heights from the elevation tiles, when they are on the phone. */
  heights: Heights | null;
  files: Map<Role, File>;
}

// MapLibre 6 loads its worker from a URL next to its module; after bundling it
// must be pointed at the copy Vite emits (also cached by the service worker).
setWorkerUrl(maplibreWorkerUrl);

const protocol = new Protocol();
let protocolAdded = false;

const TRAIL_QUERY_LAYERS = ["trail-lane-1", "trail-lane-2", "trail-lane-3", "trail-int-blue", "trail-casing"];

export async function createMapScreen(
  inst: Installed,
  files: Map<Role, File>,
  actions: { openRoutes: () => void; openHelp: () => void },
): Promise<MapScreen> {
  if (!protocolAdded) {
    addProtocol("pmtiles", protocol.tile);
    protocolAdded = true;
  }
  const url = (role: Role) => {
    const f = files.get(role);
    if (!f) return undefined;
    protocol.add(new PMTiles(new FileSource(f)));
    return `pmtiles://${f.name}`;
  };
  const basemap = url("basemap")!;
  const trailsUrl = url("trails");
  const poisUrl = url("pois");
  const streamsUrl = url("streams");
  const contoursUrl = url("contours");
  // The elevation file is read twice: hill shading (via the protocol) and
  // heights for route profiles (directly).
  const elevFile = files.get("elevation");
  const elevPm = elevFile ? new PMTiles(new FileSource(elevFile)) : null;
  if (elevPm) protocol.add(elevPm);
  const elevationUrl = elevFile ? `pmtiles://${elevFile.name}` : undefined;
  const heights = elevPm ? new Heights(async (z, x, y) => {
    const r = await elevPm.getZxy(z, x, y);
    if (!r) return null;
    const bmp = await createImageBitmap(new Blob([r.data], { type: "image/webp" }),
      { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    return decodeTerrarium(ctx.getImageData(0, 0, bmp.width, bmp.height).data, bmp.width);
  }) : null;
  const trails = new Map<number, TrailRecord>();
  const idx = files.get("trails-index");
  if (idx) for (const r of JSON.parse(await idx.text()) as TrailRecord[]) trails.set(r.id, r);

  const app = document.getElementById("app")!;
  app.replaceChildren();
  app.className = "app-map";

  // Top bar
  const scaleHost = h("div", { class: "scale", "aria-label": "סרגל קנה מידה" });
  const emergencyBtn = button(ICONS.emergency, "חירום", () => openEmergency(locator), "btn btn-emergency");
  const top = h("header", { class: "topbar" },
    h("div", { class: "north", title: "צפון" }, svg(northArrowSvg(), "north-svg")),
    scaleHost,
    emergencyBtn);
  const topPanelHost = h("div", { class: "top-panel-host" });
  const mapEl = h("div", { id: "map", class: "map" });
  const offline = h("div", { class: "offline-badge" }, "✓ עובד בלי אינטרנט");
  const accuracyWarn = h("div", { class: "accuracy-warn", hidden: true }, "המיקום לא מדויק כרגע");
  // "מסך מלא": only the map, with a narrow bar ("איפה אני?", "חזרה").
  const fullBtn = button(ICONS.map, "מסך מלא", () => openFullMap(), "btn btn-zoom btn-fullmap");
  const zoom = h("div", { class: "zoom" },
    fullBtn,
    button(ICONS.plus, "קרוב", () => map.zoomIn(), "btn btn-zoom"),
    button(ICONS.minus, "רחוק", () => map.zoomOut(), "btn btn-zoom"));
  const bottomHost = h("div", { class: "bottom-host" });
  const mainButtons = h("nav", { class: "main-buttons" },
    button(ICONS.whereAmI, "איפה אני?", () => void whereAmI(), "btn"),
    button(ICONS.howFar, "כמה רחוק?", () => startHowFar(), "btn"),
    button(ICONS.routes, "המסלולים שלי", () => actions.openRoutes(), "btn"),
    button(ICONS.help, "עזרה", () => actions.openHelp(), "btn"));
  const strip = legendStrip(openLegend);
  app.append(top, topPanelHost,
    h("div", { class: "map-wrap" }, mapEl, offline, accuracyWarn, zoom),
    bottomHost, strip, mainButtons);

  const [w, s, e, n] = inst.region.bbox;
  const pad = 0.3;
  const map = new MapLibreMap({
    container: mapEl,
    style: buildStyle({ base: location.origin + import.meta.env.BASE_URL.replace(/\/$/, ""), basemap, trails: trailsUrl, pois: poisUrl, streams: streamsUrl, elevation: elevationUrl, contours: contoursUrl }),
    bounds: [[w, s], [e, n]],
    maxBounds: [[w - pad, s - pad], [e + pad, n + pad]],
    minZoom: 6,
    maxZoom: 18,
    // A trembling finger: up to 8 px is still a tap or a hold, not a pan.
    clickTolerance: 8,
    // The map always points north (8.1).
    dragRotate: false,
    touchPitch: false,
    pitchWithRotate: false,
    rollEnabled: false,
    maxPitch: 0,
    doubleClickZoom: false,
    renderWorldCopies: false,
    attributionControl: { compact: false },
    localIdeographFontFamily: false,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  mountScaleBar(map, scaleHost);

  map.on("load", () => {
    for (const k of POI_ORDER) addSvgImage(map, `poi-${k}`, poiIconSvg(k, 64));
    const saved = sessionStorage.getItem("saba-map:view");
    if (saved) {
      const v = JSON.parse(saved) as { c: [number, number]; z: number };
      map.jumpTo({ center: v.c, zoom: v.z });
    }
  });
  map.on("moveend", () => {
    const c = map.getCenter();
    sessionStorage.setItem("saba-map:view", JSON.stringify({ c: [c.lng, c.lat], z: map.getZoom() }));
  });

  // "Works without internet" only once the app itself is cached too.
  offline.textContent = "✓ המפה שמורה בטלפון";
  void appReadyOffline(10 * 60_000).then((ok) => {
    if (ok) offline.textContent = "✓ עובד בלי אינטרנט";
  });

  const locator = new Locator();
  const me = new MeMarker(map);
  let lastFix: LonLat | null = null;
  locator.onFix((f) => {
    lastFix = [f.lon, f.lat];
    me.update(f, locator.heading);
    accuracyWarn.hidden = f.accuracy <= POOR_ACCURACY_M;
  });
  locator.onHeading(() => me.setHeading(locator.heading));
  window.addEventListener("saba-compass-tip", () =>
    toast("כדי שהחץ יראה לאן אתה פונה: הזז את הטלפון באוויר בצורת 8, כמה פעמים.", 9000));

  async function whereAmI() {
    closeSheet();
    if (locator.fix) {
      map.easeTo({ center: [locator.fix.lon, locator.fix.lat], zoom: Math.max(map.getZoom(), 15) });
      return;
    }
    toast("מחפש את המיקום שלך...", 4000);
    const r = await locator.start();
    if (r === "denied") {
      toast("אין הרשאה למיקום. בקשו מבן משפחה לאשר מיקום לאפליקציה בהגדרות הטלפון.", 10000, "toast-warn");
      return;
    }
    const found = locator.fix as { lon: number; lat: number } | null;
    if (found) {
      map.easeTo({ center: [found.lon, found.lat], zoom: Math.max(map.getZoom(), 15) });
    } else {
      toast("עדיין לא נמצא מיקום. עמדו במקום פתוח, רחוק מבניינים, ונסו שוב.", 8000, "toast-warn");
    }
  }

  // Trail card (8.4)
  function showTrailCard(rec: TrailRecord) {
    const colourKey = (rec.is_int ? "int" : (rec.color || "other")) as TrailColorKey | "int";
    const title = rec.is_int ? INT_TRAIL.labelHe : TRAIL_COLORS[colourKey as TrailColorKey]?.trailHe ?? TRAIL_COLORS.other.trailHe;
    const name = rec.name && rec.name !== title ? rec.name : "";
    openSheet([
      h("div", { class: "card-title" }, trailSwatch(colourKey), h("div", {},
        h("h2", {}, title), name ? h("p", {}, name) : null)),
      h("p", { class: "number" }, `אורך השביל כולו: ${formatDistance(rec.length_km * 1000)}`),
      h("p", { class: "note" }, "האורך נמדד לאורך השביל, מתוך המפה."),
      h("div", { class: "row" },
        button(ICONS.map, "הראה את כל השביל", () => highlightTrail(rec), "btn btn-primary")),
    ], { onClose: () => clearHighlight() });
  }

  function highlightTrail(rec: TrailRecord) {
    map.setFilter("trail-highlight", ["in", `,${rec.id},`, ["get", "rels"]]);
    map.fitBounds([[rec.bbox[0], rec.bbox[1]], [rec.bbox[2], rec.bbox[3]]], { padding: 40, maxZoom: 16 });
  }
  function clearHighlight() {
    if (map.getLayer("trail-highlight")) map.setFilter("trail-highlight", ["==", ["get", "rels"], "__none__"]);
  }

  function trailsAt(pt: PointLike & { x: number; y: number }, r = 16): TrailRecord[] {
    const layers = TRAIL_QUERY_LAYERS.filter((id) => map.getLayer(id));
    if (!layers.length) return [];
    const feats = map.queryRenderedFeatures([[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]], { layers });
    const ids = new Set<number>();
    for (const f of feats) {
      for (const id of String(f.properties?.rels ?? "").split(",").filter(Boolean)) ids.add(Number(id));
    }
    const recs = [...ids].map((id) => trails.get(id)).filter((x): x is TrailRecord => !!x);
    // Show a whole trail, not its sections: drop children of a listed parent.
    const listed = new Set(recs.map((r) => r.id));
    return recs.filter((r) => !(r.parent && listed.has(r.parent)));
  }

  // While a planned route's card is open, a card for a point or a trail
  // would close it and erase the route: say so instead.
  function routeCardOpen(): boolean {
    if (!routeDrag) return false;
    toast("כרטיס המסלול פתוח: סגרו אותו קודם. את הנקודות שבדרך אפשר לקרוא בכרטיס.", 6000);
    return true;
  }
  function onTrailClick(ev: MapMouseEvent) {
    if (map.getLayer("my-points")) {
      const r = 18;
      const hit = map.queryRenderedFeatures([[ev.point.x - r, ev.point.y - r], [ev.point.x + r, ev.point.y + r]], { layers: ["my-points"] })[0];
      if (hit) {
        if (!routeCardOpen()) window.dispatchEvent(new CustomEvent("saba-point-click", { detail: hit.properties }));
        return;
      }
    }
    if (map.getLayer("pois")) {
      const r = 18;
      const hit = map.queryRenderedFeatures([[ev.point.x - r, ev.point.y - r], [ev.point.x + r, ev.point.y + r]], { layers: ["pois"] })[0];
      if (hit && hit.geometry.type === "Point") {
        const [lon, lat] = hit.geometry.coordinates;
        if (!routeCardOpen()) window.dispatchEvent(new CustomEvent("saba-poi-click", { detail: { ...hit.properties, lon, lat } }));
        return;
      }
    }
    const recs = trailsAt(ev.point);
    if (!recs.length || routeCardOpen()) return;
    if (recs.length === 1) return showTrailCard(recs[0]);
    openSheet([
      h("h2", {}, "איזה שביל?"),
      ...recs.slice(0, 6).map((r) => {
        const key = (r.is_int ? "int" : (r.color || "other")) as TrailColorKey | "int";
        const label = r.is_int ? INT_TRAIL.labelHe : (TRAIL_COLORS[key as TrailColorKey]?.trailHe ?? TRAIL_COLORS.other.trailHe);
        return h("button", { type: "button", class: "btn btn-choice", onclick: () => showTrailCard(r) },
          trailSwatch(key), h("span", { class: "label" }, r.name && r.name !== label ? `${label}: ${r.name}` : label));
      }),
    ]);
  }

  // "כמה רחוק?" (8.5)
  let howFar: { points: LonLat[]; banner: HTMLElement } | null = null;
  function setMeasure(features: Feature[]) {
    (map.getSource("measure") as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features } as FeatureCollection);
  }
  function startHowFar() {
    closeSheet();
    endHowFar();
    const useGps = !!locator.fix;
    const banner = h("div", { class: "howfar-banner" },
      h("p", { class: "big" }, useGps ? "לחצו על נקודה במפה" : "לחצו על נקודה ראשונה במפה"),
      button(ICONS.close, "ביטול", () => endHowFar(), "btn"));
    topPanelHost.append(banner);
    howFar = { points: [], banner };
    mapEl.classList.add("crosshair");
  }
  function endHowFar() {
    howFar?.banner.remove();
    howFar = null;
    mapEl.classList.remove("crosshair");
    setMeasure([]);
  }
  function onHowFarClick(ev: MapMouseEvent) {
    if (!howFar) return;
    const p: LonLat = [ev.lngLat.lng, ev.lngLat.lat];
    const from = lastFix && locator.fix ? lastFix : howFar.points[0];
    if (!from) {
      howFar.points.push(p);
      setMeasure([{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: p } }]);
      (howFar.banner.querySelector("p") as HTMLElement).textContent = "עכשיו לחצו על הנקודה השנייה";
      return;
    }
    showHowFarResult(from, p, !!(lastFix && locator.fix));
    howFar.banner.remove();
    howFar = null;
    mapEl.classList.remove("crosshair");
  }
  function showHowFarResult(from: LonLat, to: LonLat, fromIsMe: boolean) {
    const air = airDistanceM(from, to);
    const brg = bearingDeg(from, to);
    const features: Feature[] = [
      { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [from, to] } },
      { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: from } },
      { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: to } },
    ];
    const lines: HTMLElement[] = [
      h("div", { class: "result-line" },
        svg(`<svg viewBox="0 0 40 40" width="56" height="56"><g transform="rotate(${brg.toFixed(0)} 20 20)"><path d="M20 3 L30 22 L22 19 L22 37 L18 37 L18 19 L10 22 Z" fill="#111"/></g></svg>`, "dir-arrow"),
        h("p", { class: "number" }, `בקו אווירי: ${formatDistance(air)}, לכיוון ${compassWord(brg)}`)),
    ];
    const along = alongTrail(from, to);
    if (along) {
      features[0] = { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: along.coords } };
      const minutes = estimateMinutes(along.lengthM, 0, loadSettings().paceKmh);
      lines.push(h("p", { class: "number" }, `לאורך השביל: ${formatDistance(along.lengthM)}, ${formatDuration(minutes)} הליכה`));
    } else if (fromIsMe) {
      lines.push(h("p", { class: "note" }, "המרחק לאורך השביל לא ידוע: אתה והנקודה לא על אותו שביל מסומן."));
    }
    setMeasure(features);
    openSheet([
      h("h2", {}, fromIsMe ? "מהמקום שלך עד הנקודה" : "בין שתי הנקודות"),
      ...lines,
    ], { onClose: () => setMeasure([]) });
  }
  function alongTrail(from: LonLat, to: LonLat): { lengthM: number; coords: LonLat[] } | null {
    if (!map.getSource("trails")) return null;
    const a = trailsAt(map.project(from), 22);
    const b = new Set(trailsAt(map.project(to), 22).map((r) => r.id));
    let best: { lengthM: number; coords: LonLat[] } | null = null;
    for (const rec of a) {
      if (!b.has(rec.id)) continue;
      const feats = map.querySourceFeatures("trails", {
        sourceLayer: "trails",
        filter: ["in", `,${rec.id},`, ["get", "rels"]],
      });
      const lines: LonLat[][] = [];
      for (const f of feats) {
        if (f.geometry.type === "LineString") lines.push(f.geometry.coordinates as LonLat[]);
        else if (f.geometry.type === "MultiLineString") lines.push(...(f.geometry.coordinates as LonLat[][]));
      }
      const p = pathAlongLines(lines, from, to, 30);
      if (p && (!best || p.lengthM < best.lengthM)) best = p;
    }
    return best;
  }

  // Dragging the route line: press and hold, then move and let go.
  // STILL_PX matches the map's clickTolerance: a trembling finger is still a
  // hold. A release closer than DROP_PX to where the line lifted is no edit.
  const HOLD_MS = 500, STILL_PX = 8, DROP_PX = 12;
  let routeDrag: ((grab: LonLat, drop: LonLat) => void) | null = null;
  let press: { timer: number; x: number; y: number; grab: LonLat; id: number } | null = null;
  let lifted: { grab: LonLat; last: LonLat; id: number; x: number; y: number; lastPt: { x: number; y: number } } | null = null;
  let swallowClick = false;
  // While lifted: a dashed line from where it was grabbed to the finger, and a dot.
  const dragShow = (grab: LonLat | null, at?: LonLat) => setMeasure(!grab || !at ? [] : [
    { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [grab, at] } },
    { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: at } },
  ]);
  function onRouteLine(pt: { x: number; y: number }): boolean {
    const layers = ["my-route", "my-route-casing"].filter((id) => map.getLayer(id));
    const r = 7;
    return layers.length > 0 && map.queryRenderedFeatures([[pt.x - r, pt.y - r], [pt.x + r, pt.y + r]], { layers }).length > 0;
  }
  function cancelPress() {
    if (press) clearTimeout(press.timer);
    press = null;
  }
  function endLift(drop: boolean) {
    if (!lifted) return;
    const { grab, last } = lifted;
    lifted = null;
    map.dragPan.enable();
    dragShow(null);
    // The release may also count as a click: it must not open a trail card.
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 400);
    if (drop) routeDrag?.(grab, last);
  }
  // Pointer events, not map events: the map sends no mouse or touch moves
  // while it pans, and a pan must cancel the hold.
  const container = map.getCanvasContainer();
  const pointers = new Set<number>();
  const at = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    const pt = { x: e.clientX - r.left, y: e.clientY - r.top };
    const ll = map.unproject([pt.x, pt.y]);
    return { pt, ll: [ll.lng, ll.lat] as LonLat };
  };
  container.addEventListener("pointerdown", (e) => {
    // Another finger (a pinch), or a release that never came: never an edit.
    if (lifted) { endLift(false); return; }
    if (e.isPrimary) pointers.clear(); // a new gesture: no stale fingers
    pointers.add(e.pointerId);
    cancelPress();
    if (pointers.size !== 1 || !routeDrag) return; // two fingers: zoom
    if (e.pointerType === "mouse" && e.button !== 0) return; // left button only
    const { pt, ll } = at(e);
    if (!onRouteLine(pt)) return;
    const id = e.pointerId;
    press = {
      x: pt.x, y: pt.y, grab: ll, id,
      timer: window.setTimeout(() => {
        press = null;
        lifted = { grab: ll, last: ll, id, x: pt.x, y: pt.y, lastPt: pt };
        map.dragPan.disable();
        navigator.vibrate?.(40);
        dragShow(ll, ll);
        toast("גררו את הקו למקום החדש, ושחררו.", 4000);
      }, HOLD_MS),
    };
  });
  window.addEventListener("pointermove", (e) => {
    if (press && e.pointerId === press.id) {
      const { pt } = at(e);
      if (Math.hypot(pt.x - press.x, pt.y - press.y) > STILL_PX) cancelPress();
    } else if (lifted && e.pointerId === lifted.id) {
      const { pt, ll } = at(e);
      lifted.last = ll;
      lifted.lastPt = pt;
      dragShow(lifted.grab, ll);
    }
  });
  window.addEventListener("pointerup", (e) => {
    pointers.delete(e.pointerId);
    if (press && e.pointerId === press.id) cancelPress();
    if (lifted && e.pointerId === lifted.id) {
      const moved = Math.hypot(lifted.lastPt.x - lifted.x, lifted.lastPt.y - lifted.y);
      endLift(moved >= DROP_PX);
    }
  });
  window.addEventListener("pointercancel", (e) => {
    pointers.delete(e.pointerId);
    cancelPress();
    endLift(false);
  });
  map.on("movestart", () => cancelPress()); // any pan or zoom is not a hold
  const setRouteDrag = (fn: ((grab: LonLat, drop: LonLat) => void) | null) => {
    routeDrag = fn;
    if (!fn) { cancelPress(); endLift(false); }
  };

  let clickHandler: ((p: LonLat) => void) | null = null;
  map.on("click", (ev) => {
    if (swallowClick) return;
    // A short press on the draggable route line: no trail card, which would
    // close the route's card and erase the route.
    if (routeDrag && !clickHandler && onRouteLine(ev.point)) return;
    if (clickHandler) clickHandler([ev.lngLat.lng, ev.lngLat.lat]);
    else if (howFar) onHowFarClick(ev);
    // Full map (the route, navigation): a tap only moves the map. A card
    // would cover the bar and "סיים", and a point card can plan a new route.
    // The regular screen's "מסך מלא" is only for looking: cards are fine.
    else if (!fullMap || lookingOnly) onTrailClick(ev);
  });
  const routingFile = files.get("routing");
  // What shows around the map: a top panel (planning) hides the main buttons
  // and legend; full map also hides the zoom buttons, unless asked for.
  let hasTopPanel = false, fullMap = false, zoomInFull = false, lookingOnly = false;
  const applyChrome = () => {
    mainButtons.hidden = strip.hidden = hasTopPanel || fullMap;
    zoom.hidden = fullMap && !zoomInFull;
    fullBtn.hidden = hasTopPanel || fullMap;
  };
  const setTopPanel = (el: HTMLElement | null) => {
    topPanelHost.replaceChildren(...(el ? [el] : []));
    hasTopPanel = !!el;
    applyChrome();
  };
  const setFullMap = (on: boolean) => {
    fullMap = on;
    lookingOnly = false;
    if (!on) zoomInFull = false;
    applyChrome();
  };
  function openFullMap() {
    closeSheet();
    setFullMap(true);
    lookingOnly = true;
    const end = () => { bottomHost.replaceChildren(); setFullMap(false); map.resize(); };
    bottomHost.replaceChildren(h("div", { class: "full-bar" },
      button(ICONS.whereAmI, "איפה אני?", () => void whereAmI(), "btn btn-small"),
      button(ICONS.back, "חזרה", () => end(), "btn btn-small")));
    map.resize(); // the map just grew
  }
  const setClickHandler = (fn: ((p: LonLat) => void) | null) => {
    clickHandler = fn;
    mapEl.classList.toggle("crosshair", !!fn);
  };

  return {
    map,
    locator,
    me,
    trails,
    setBottom: (el) => bottomHost.replaceChildren(...(el ? [el] : [])),
    setFullMap,
    setZoomButtons: (on) => { zoomInFull = on; applyChrome(); },
    whereAmI,
    setRoute: (coords) => {
      (map.getSource("route") as GeoJSONSource | undefined)?.setData({
        type: "FeatureCollection",
        features: coords ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } }] : [],
      });
    },
    setTopPanel,
    setClickHandler,
    setRouteDrag,
    cancelModes: () => {
      setRouteDrag(null);
      setClickHandler(null);
      setTopPanel(null);
      endHowFar(); // also clears the markers of a half-done plan
      bottomHost.replaceChildren(); // the full-screen route's bar
      setFullMap(false);
    },
    router: routingFile ? new Router(routingFile) : null,
    heights,
    files,
  };
}

export function addSvgImage(map: MlMap, id: string, markup: string) {
  const img = new Image(64, 64);
  img.onload = () => {
    if (!map.hasImage(id)) map.addImage(id, img, { pixelRatio: 2 });
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
}
