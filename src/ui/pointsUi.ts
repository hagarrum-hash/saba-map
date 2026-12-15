// "הנקודות שלי" on the map, the point card, and the family section to add
// and delete points.
import type { GeoJSONSource } from "maplibre-gl";
import { airDistanceM, compassWord, bearingDeg, formatDistance } from "../geo";
import { MY_POINT } from "../legend";
import { addPoint, deletePoint, listPoints } from "../points";
import { button, h, ICONS, openSheet, promptDialog, toast } from "./dom";
import { addSvgImage, type MapScreen } from "./mapScreen";
import { showPlanned } from "./planUi";

export function mountPointsLayer(ms: MapScreen): void {
  const map = ms.map;
  const refresh = async () => {
    const pts = await listPoints();
    (map.getSource("my-points") as GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: pts.map((p) => ({ type: "Feature", properties: { id: p.id, name: p.name },
        geometry: { type: "Point", coordinates: [p.lon, p.lat] } })),
    });
  };
  const add = () => {
    if (map.getSource("my-points")) return;
    addSvgImage(map, "my-point", MY_POINT.svg(64));
    map.addSource("my-points", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({
      id: "my-points", type: "symbol", source: "my-points",
      layout: {
        "icon-image": "my-point", "icon-size": 1, "icon-allow-overlap": true,
        "text-field": ["step", ["zoom"], "", 11, ["get", "name"]],
        "text-font": ["Noto Sans Medium"], "text-size": 17, "text-anchor": "top", "text-offset": [0, 1.2],
        "text-optional": true, "text-max-width": 10,
      },
      paint: { "text-color": "#3E2723", "text-halo-color": "#FFFFFF", "text-halo-width": 2.5 },
    });
    void refresh();
  };
  if (map.isStyleLoaded()) add(); else map.once("load", add);
  window.addEventListener("saba-points-changed", () => void refresh());

  window.addEventListener("saba-point-click", ((ev: CustomEvent<{ id: string; name: string }>) => {
    void (async () => {
      const p = (await listPoints()).find((x) => x.id === ev.detail.id);
      if (!p) return;
      const fix = ms.locator.fix;
      const lines: HTMLElement[] = [h("h2", {}, p.name), h("p", { class: "note" }, MY_POINT.sentenceHe)];
      if (fix) {
        const d = airDistanceM([fix.lon, fix.lat], [p.lon, p.lat]);
        lines.push(h("p", { class: "big" }, `בקו אווירי: ${formatDistance(d)}, לכיוון ${compassWord(bearingDeg([fix.lon, fix.lat], [p.lon, p.lat]))}`));
      }
      const planHere = button(ICONS.howFar, "תכנן מסלול לכאן מהמקום שלי", async () => {
        const f = ms.locator.fix;
        if (!f || !ms.router) {
          toast(!ms.router ? "כדי לתכנן מסלולים צריך עדכון למפה." : "עדיין לא נמצא מיקום. לחצו קודם על 'איפה אני?'.", 6000, "toast-warn");
          return;
        }
        const r = await ms.router.route([[f.lon, f.lat], [p.lon, p.lat]]);
        if (!r.ok) {
          toast(r.reason === "far" ? "אחת הנקודות רחוקה מכל שביל או דרך במפה." : "אין דרך שמחברת לנקודה הזו בשבילים שבמפה.", 7000, "toast-warn");
          return;
        }
        showPlanned(ms, r.coords, r.lengthM, r.byClass, r.snapM,
          { title: `מסלול אל ${p.name}`, waypoints: [[f.lon, f.lat], [p.lon, p.lat]], at: r.at });
      }, "btn btn-primary");
      openSheet([...lines, planHere]);
    })();
  }) as EventListener);
}

/** Family settings: list, delete, and add by tapping the map. */
export function pointsSection(ms: MapScreen, closeScreens: () => void): HTMLElement {
  const list = h("div", { class: "col" });
  const render = async () => {
    list.replaceChildren();
    const pts = await listPoints();
    if (!pts.length) list.append(h("p", { class: "note" }, "עוד אין נקודות."));
    for (const p of pts) {
      list.append(h("div", { class: "route-row" }, h("span", {}, p.name),
        button(ICONS.trash, "מחק", async () => { await deletePoint(p.id); void render(); }, "btn btn-small")));
    }
  };
  void render();
  const addBtn = button(ICONS.gps, "הוסף נקודה בלחיצה על המפה", () => {
    closeScreens();
    const panel = h("div", { class: "howfar-banner" },
      h("p", { class: "big" }, "לחצו על המקום במפה"),
      button(ICONS.close, "ביטול", () => end(), "btn"));
    const end = () => { ms.setClickHandler(null); ms.setTopPanel(null); };
    ms.setTopPanel(panel);
    ms.setClickHandler(async ([lon, lat]) => {
      end();
      const name = await promptDialog("איך לקרוא לנקודה?", "שמור את הנקודה", "נקודה שלי");
      if (name === null) return;
      await addPoint({ name, lon, lat });
      toast(`✓ הנקודה "${name}" נשמרה`, 4000);
    });
  }, "btn");
  return h("div", { class: "col" },
    h("p", { class: "note" }, "נקודות מיוחדות לסבא. מופיעות על המפה עם כוכב. אפשר גם לייבא נקודות מקובץ GPX (למעלה). נשמרות רק בטלפון."),
    addBtn, list);
}
