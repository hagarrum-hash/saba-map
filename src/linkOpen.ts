// Route links from Grandpa's Claude app. Claude writes an https link to
// open.html; its button sends sabamap://open?p=LAT,LON&...&back=1&km=6 to
// Android, which opens this app. Claude only chose the points: the route is
// planned here, on the app's own trail network, and shown with the usual card.
import type { LonLat } from "./geo";
import { isNative } from "./native";
import { createDeduper, linkExplanation, linkTitle, nameAt, parsePlanLink } from "./planLink";
import type { Place } from "./placesSearch";
import { listPoints } from "./points";
import { toast } from "./ui/dom";
import type { MapScreen } from "./ui/mapScreen";
import { planRouteScreen, showPlanned } from "./ui/planUi";
import { isNavigating } from "./ui/routesUi";
import { loadPlaces } from "./ui/searchUi";

const FIX_WAIT_MS = 10_000;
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

export async function handleLink(ms: MapScreen, url: string): Promise<void> {
  if (!fresh(url, Date.now())) return;
  const link = parsePlanLink(url);
  if (!link) {
    toast("הקישור לא תקין. בקשו מ-Claude קישור חדש.", 9000, "toast-warn");
    return;
  }
  if (isNavigating()) {
    toast("הגיע מסלול חדש מ-Claude. הוא לא יוחלף באמצע ניווט. פתחו את הקישור שוב אחרי הסיום.", 12000, "toast-warn");
    return;
  }
  document.querySelectorAll(".screen").forEach((el) => el.remove());
  if (!ms.router) {
    planRouteScreen(ms); // offers to download the trail network
    return;
  }

  const mine = (await listPoints()).map((p) => [p.name, "my_point", p.lon, p.lat, ""] as Place);
  const places = [...mine, ...(await loadPlaces(ms))];
  const points = [...link.points];
  const names = points.map((p) => nameAt(p, places) ?? "נקודה במפה");

  if (points.length === 1) {
    const me = await waitForFix(ms);
    if (!me) {
      ms.map.easeTo({ center: points[0], zoom: Math.max(ms.map.getZoom(), 13) });
      planRouteScreen(ms, { end: points[0], name: names[0] });
      return;
    }
    points.unshift(me);
    names.unshift("המקום שלך");
  }

  toast("מחשב את המסלול מ-Claude...", 3000);
  const r = await ms.router.route(points);
  if (!r.ok) {
    ms.map.easeTo({ center: points[r.index], zoom: Math.max(ms.map.getZoom(), 13) });
    toast(r.reason === "far"
      ? `${names[r.index]} רחוקה מכל שביל או דרך במפה. בקשו מ-Claude מקום אחר.`
      : `אין דרך בשבילים שבמפה בין ${names[r.index - 1]} ל${names[r.index]}. בקשו מ-Claude מקום אחר.`,
    12000, "toast-warn");
    return;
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
  });
}

/** Links that open the app (Android), also the one that started it. The test
 *  hook __openLink lets the browser tests send a link the same way. */
export async function listenForLinks(ms: MapScreen): Promise<void> {
  (window as unknown as { __openLink: (u: string) => Promise<void> }).__openLink = (u) => handleLink(ms, u);
  if (!isNative()) return;
  const { App } = await import("@capacitor/app");
  await App.addListener("appUrlOpen", (e) => void handleLink(ms, e.url));
  const launch = await App.getLaunchUrl();
  if (launch?.url) await handleLink(ms, launch.url);
}
