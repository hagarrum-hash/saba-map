// Legend: built only from legend.ts, the same source as the map style.
import {
  CEMETERY, CONTOURS, HILLSHADE, INT_TRAIL, ME, MY_POINT, MY_ROUTE, POI_ORDER, POI_TYPES, STREAM, TRAIL_COLORS, TRAIL_COLOR_ORDER, UNMARKED,
  type PoiKind, type TrailColorKey,
} from "../legend";
import { button, h, ICONS, openScreen, svg } from "./dom";

export function trailSwatch(color: TrailColorKey | "int" | "unmarked" | "route"): SVGElement {
  const line = (stroke: string, w: number, extra = "") =>
    `<path d="M4 20 C 20 6, 40 30, 60 12" stroke="${stroke}" stroke-width="${w}" fill="none" stroke-linecap="round" ${extra}/>`;
  let body: string;
  if (color === "int") {
    body = line("#fff", 12) + line(INT_TRAIL.blue, 7) + line(INT_TRAIL.orange, 4, 'stroke-dasharray="6 6" stroke-linecap="butt"');
  } else if (color === "unmarked") {
    body = line(UNMARKED.hex, 4, 'stroke-dasharray="9 6" stroke-linecap="butt"');
  } else if (color === "route") {
    body = line(MY_ROUTE.casing, 18) + line(MY_ROUTE.hex, 10);
  } else {
    body = line("#fff", 12) + line(TRAIL_COLORS[color].hex, 7);
  }
  return svg(`<svg viewBox="0 0 64 32" width="64" height="32">${body}</svg>`, "swatch");
}

export function poiIconSvg(kind: PoiKind, size = 40): string {
  const t = POI_TYPES[kind];
  return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
    <circle cx="16" cy="16" r="15" fill="${t.color}" stroke="#fff" stroke-width="2"/>
    <g transform="translate(4 4)"><path d="${t.path}" fill="#fff"/></g></svg>`;
}

function row(icon: Node, title: string, text: string): HTMLElement {
  return h("div", { class: "legend-row" }, h("div", { class: "legend-icon" }, icon),
    h("div", {}, h("strong", {}, title), h("p", {}, text)));
}

export function openLegend(): void {
  const colours = TRAIL_COLOR_ORDER.filter((k) => k !== "other" && k !== "yellow").map((k) =>
    row(trailSwatch(k), TRAIL_COLORS[k].trailHe,
      `על המפה כתובה לאורך הקו המילה "${TRAIL_COLORS[k].labelHe}".`));
  const me = svg(`<svg viewBox="0 0 40 40" width="48" height="48"><path d="M20 2 L28 15 L12 15 Z" fill="${ME.hex}" stroke="#fff" stroke-width="2"/><circle cx="20" cy="24" r="9" fill="${ME.hex}" stroke="#fff" stroke-width="3"/></svg>`, "swatch");
  const scale = svg(`<svg viewBox="0 0 64 32" width="64" height="32"><path d="M4 12v12h56V12" stroke="#111" stroke-width="4" fill="none"/></svg>`, "swatch");
  openScreen("מקרא", [
    row(trailSwatch("red"), "קו צבעוני: שביל מסומן",
      "בשטח תראו פס בצבע הזה בין שני פסים לבנים. הצבע רק מבדיל בין שבילים, הוא לא אומר כמה השביל קשה."),
    ...colours,
    row(trailSwatch("yellow"), TRAIL_COLORS.yellow.trailHe, "שביל ירושלים. בשטח: פס צהוב בין שני פסים כחולים."),
    row(trailSwatch("other"), "קו חום: שביל מסומן בצבע אחר", "שביל מסומן שהצבע שלו לא ידוע למפה. בדקו את הסימון בשטח."),
    row(trailSwatch("int"), INT_TRAIL.labelHe, "סימון בשלושה צבעים: לבן, כחול וכתום."),
    row(trailSwatch("unmarked"), UNMARKED.labelHe, "אפור מקווקו: שביל או דרך עפר לא מסומנים. בשטח אין סימון."),
    row(trailSwatch("route"), MY_ROUTE.labelHe, "קו צהוב עבה עם שוליים שחורים: המסלול שבחרתם."),
    row(svg(`<svg viewBox="0 0 64 32" width="64" height="32"><path d="M2 24 C 16 8, 30 28, 44 14 S 58 10, 62 8" stroke="${STREAM.hex}" stroke-width="4" fill="none" stroke-linecap="round"/></svg>`, "swatch"), STREAM.labelHe,
      "קו תכלת מתפתל: נחל. השם שלו כתוב לאורכו בכחול כהה. ברוב השנה הנחל יבש."),
    row(svg(`<svg viewBox="0 0 64 32" width="64" height="32"><rect x="4" y="4" width="56" height="24" rx="3" fill="${CEMETERY.hex}" stroke="#757575"/></svg>`, "swatch"), CEMETERY.labelHe,
      "שטח אפור: בית קברות. טוב לדעת איפה אתה."),
    row(me, ME.labelHe, "הנקודה הכחולה היא אתה. החץ מראה לאן אתה פונה. העיגול השקוף סביבה מראה כמה המיקום מדויק."),
    row(svg(MY_POINT.svg(44), "swatch"), MY_POINT.labelHe, MY_POINT.sentenceHe),
    ...POI_ORDER.map((k) => row(svg(poiIconSvg(k, 44), "swatch"), POI_TYPES[k].labelHe, POI_TYPES[k].sentenceHe)),
    row(svg(`<svg viewBox="0 0 64 32" width="64" height="32"><path d="M2 26 C 18 6, 46 6, 62 26" stroke="${CONTOURS.hex}" stroke-width="1.5" fill="none"/><path d="M10 26 C 22 14, 42 14, 54 26" stroke="${CONTOURS.indexHex}" stroke-width="3" fill="none"/></svg>`, "swatch"), CONTOURS.labelHe, CONTOURS.sentenceHe),
    row(svg(`<svg viewBox="0 0 64 32" width="64" height="32"><defs><linearGradient id="hs" x1="0" x2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="${HILLSHADE.shadow}" stop-opacity="0.6"/></linearGradient></defs><path d="M2 30 L32 4 L62 30 Z" fill="url(#hs)"/></svg>`, "swatch"), HILLSHADE.labelHe, HILLSHADE.sentenceHe),
    row(scale, "הסרגל למעלה", "אורך הקו הזה על המסך שווה למרחק שכתוב עליו, במציאות."),
    row(svg(northArrowSvg(), "swatch"), "החץ צ׳", "הצפון תמיד למעלה. המפה לא מסתובבת."),
  ], { cls: "screen-legend" });
}

export function northArrowSvg(): string {
  return `<svg viewBox="0 0 40 48" width="40" height="48"><path d="M20 2 L32 30 L20 24 L8 30 Z" fill="#111"/><text x="20" y="46" text-anchor="middle" font-size="16" font-weight="700" fill="#111">צ</text></svg>`;
}

/** The fixed legend strip above the bottom buttons (8.2). */
export function legendStrip(onFull: () => void): HTMLElement {
  const item = (sw: SVGElement, text: string) => h("div", { class: "strip-item" }, sw, h("span", {}, text));
  const marked = svg(`<svg viewBox="0 0 64 32" width="48" height="24">
    <path d="M4 10 H60" stroke="#fff" stroke-width="9"/><path d="M4 10 H60" stroke="${TRAIL_COLORS.red.hex}" stroke-width="5"/>
    <path d="M4 24 H60" stroke="#fff" stroke-width="9"/><path d="M4 24 H60" stroke="${TRAIL_COLORS.blue.hex}" stroke-width="5"/></svg>`, "swatch");
  return h("div", { class: "legend-strip" },
    item(marked, "שביל מסומן"),
    item(trailSwatch("int"), INT_TRAIL.labelHe),
    item(trailSwatch("unmarked"), UNMARKED.labelHe),
    item(trailSwatch("route"), MY_ROUTE.labelHe),
    button(ICONS.legend, "מקרא מלא", onFull, "btn btn-small"));
}
