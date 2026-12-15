// Route links from Grandpa's Claude app. Claude writes an https link to
// open.html; its button sends sabamap://open?p=LAT,LON&...&back=1&km=6 to
// Android, which opens this app. Claude only chose the points: the route is
// planned here, on the app's own trail network, and shown with the usual card.
import { closesLoop, type LonLat } from "./geo";
import { isNative } from "./native";
import { createDeduper, createLaunchMemory, linkExplanation, linkTitle, nameAt, parsePlanLink } from "./planLink";
import type { Place } from "./placesSearch";
import { listPoints } from "./points";
import { closeSheet, toast } from "./ui/dom";
import type { MapScreen } from "./ui/mapScreen";
import { planRouteScreen, setMarkers, showPlanned } from "./ui/planUi";
import { isNavigating } from "./ui/routesUi";
import { loadPlaces } from "./ui/searchUi";

const FIX_WAIT_MS = 10_000;
const UNNAMED = "נקודה במפה";
const HERE = "המקום שלך";
const ORDINAL = ["הראשונה", "השנייה", "השלישית", "הרביעית", "החמישית", "השישית", "השביעית", "השמינית"];
const fresh = createDeduper();

/** Grandpa's position, waiting up to FIX_WAIT_MS for the first fix. */
function waitForFix(ms: MapScreen): Promise<LonLat | null> {
  void ms.locator.start();
  const now = ms.locator.fix;
  if (now) return Promise.resolve([now.lon, now.lat]);
  return new Promise((resolve) => {
    const timer = setTimeout(() => { off(); resolve(null); }, FIX_WAIT_MS);
    const off = ms.locator.onFix((f) => {
      clearTimeout(timer);
      off();
      resolve([f.lon, f.lat]);
    });
  });
}

/** Navigation may have started while the link was being worked on: then
 *  nothing on the screen is touched. */
function navigationRuns(): boolean {
  if (!isNavigating()) return false;
  toast("הגיע מסלול חדש מ-Claude. הוא לא יוחלף באמצע ניווט. פתחו את הקישור שוב אחרי הסיום.", 12000, "toast-warn");
  return true;
}

/** Screens, a half-done plan, adding a point or "כמה רחוק?" would hide
 *  Claude's route or replace it with one stray tap. */
function clearTheMap(ms: MapScreen): void {
  document.querySelectorAll(".screen").forEach((el) => el.remove());
  ms.cancelModes();
  ms.setRoute(null); // an older route must not look like Claude's
}

/** Handles a route link. Returns false only when it should be handled again
 *  later: the trail network is not on the phone yet. */
export async function handleLink(ms: MapScreen, url: string): Promise<boolean> {
  if (!fresh(url, Date.now())) return true;
  const link = parsePlanLink(url);
  if (!link) {
    toast("הקישור לא תקין. בקשו מ-Claude קישור חדש.", 9000, "toast-warn");
    return true;
  }
  if (navigationRuns()) return true;
  clearTheMap(ms);
  closeSheet(); // an earlier card must not look like the answer to this link
  if (!ms.router) {
    planRouteScreen(ms); // offers to download the trail network
    return false;
  }

  try {
    const mine = (await listPoints()).map((p) => [p.name, "my_point", p.lon, p.lat, ""] as Place);
    const places = [...mine, ...(await loadPlaces(ms))];
    const points = [...link.points];
    const names = points.map((p) => nameAt(p, places) ?? UNNAMED);
    const fromHere = points.length === 1;
    const last = points.length - 1 + (fromHere ? 1 : 0);
    const label = (i: number) => (fromHere && i === 0 ? HERE
      : names[i] === UNNAMED ? `הנקודה ${ORDINAL[i - (fromHere ? 1 : 0)]} בקישור` : `"${names[i]}"`);
    const tapStart = (end: LonLat, name: string) => {
      ms.map.easeTo({ center: end, zoom: Math.max(ms.map.getZoom(), 13) });
      planRouteScreen(ms, { end, name });
    };

    if (fromHere) {
      const me = await waitForFix(ms);
      if (navigationRuns()) return true;
      if (!me) {
        clearTheMap(ms);
        tapStart(points[0], names[0]);
        return true;
      }
      points.unshift(me);
      names.unshift(HERE);
    }

    toast("מחשב את המסלול מ-Claude...", 3000);
    const r = await ms.router.route(points);
    if (navigationRuns()) return true;
    clearTheMap(ms);
    if (!r.ok) {
      const i = r.index;
      if (fromHere && (i === 0 || r.reason === "no-connection")) {
        // Like "חפש מקום": the problem is where Grandpa is, so he taps a start.
        toast(i === 0 && r.reason === "far"
          ? `${HERE} רחוק מכל שביל או דרך במפה. לחצו במפה על מקום היציאה.`
          : `אין דרך בשבילים שבמפה מהמקום שלך אל ${label(last)}. לחצו במפה על מקום יציאה אחר.`,
        12000, "toast-warn");
        tapStart(points[last], names[last]);
        return true;
      }
      ms.map.easeTo({ center: points[i], zoom: Math.max(ms.map.getZoom(), 13) });
      setMarkers(ms, r.reason === "far" ? [points[i]] : [points[i - 1], points[i]]);
      toast(r.reason === "far"
        ? `אין שביל או דרך במפה ליד ${label(i)}. בקשו מ-Claude מקום אחר.`
        : `אין דרך בשבילים שבמפה בין ${label(i - 1)} לבין ${label(i)}. בקשו מ-Claude מקום אחר.`,
      12000, "toast-warn");
      return true;
    }

    let { coords, lengthM, byClass } = r;
    if (link.back) {
      coords = [...coords, ...[...coords].reverse().slice(1)];
      lengthM *= 2;
      byClass = byClass.map((m) => m * 2);
    }
    showPlanned(ms, coords, lengthM, byClass, r.snapM, {
      title: linkTitle(names, link.back),
      explanation: linkExplanation(names, lengthM, link.km),
      outAndBack: link.back,
      waypoints: points, // out and back: the way out's (a drag keeps every stop)
      at: r.at,
      loop: closesLoop(points),
    });
  } catch (e) {
    console.warn("route link", e);
    if (!isNavigating()) toast("לא הצלחתי לטעון את מפת השבילים. נסו שוב.", 9000, "toast-warn");
  }
  return true;
}

/** Links that open the app (Android), also the one that started it. The test
 *  hook __openLink lets the browser tests send a link the same way. */
export async function listenForLinks(ms: MapScreen): Promise<void> {
  (window as unknown as { __openLink: (u: string) => Promise<boolean> }).__openLink = (u) => handleLink(ms, u);
  if (!isNative()) return;
  const { App } = await import("@capacitor/app");
  // After a reload (map update, "נסה שוב") Capacitor reports the launch link
  // again, and at start it also comes as appUrlOpen: show it once per session.
  const memory = createLaunchMemory(sessionStorage);
  const launch = (await App.getLaunchUrl())?.url ?? null;
  const replay = launch !== null && memory.seen(launch);
  const startedAt = Date.now();
  const handle = async (url: string) => {
    if (await handleLink(ms, url) && url === launch) memory.remember(url);
  };
  await App.addListener("appUrlOpen", (e) => {
    if (replay && e.url === launch && Date.now() - startedAt < 5000) return;
    void handle(e.url).catch((err) => console.warn("route link", err));
  });
  if (launch && !replay) await handle(launch);
}
