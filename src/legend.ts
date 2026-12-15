// The single source of colours and symbols (CLAUDE.md 8.1).
// Both the map style (mapStyle.ts) and the legend screens are built from
// this file, so the legend can never disagree with the map.
//
// Grandpa has trouble telling red from green (DECISIONS.md), so:
//  - every trail line also carries its colour name as text (labelHe),
//  - red is bright and green is dark, so they differ in lightness too.

export type TrailColorKey =
  | "red" | "blue" | "green" | "black" | "purple" | "orange" | "yellow" | "other";

export interface TrailColor {
  hex: string;
  /** Word written on the map line and in cards: "אדום". */
  labelHe: string;
  /** "שביל אדום". */
  trailHe: string;
}

export const TRAIL_COLORS: Record<TrailColorKey, TrailColor> = {
  red: { hex: "#E8261C", labelHe: "אדום", trailHe: "שביל אדום" },
  blue: { hex: "#1565C0", labelHe: "כחול", trailHe: "שביל כחול" },
  green: { hex: "#0B6B2E", labelHe: "ירוק", trailHe: "שביל ירוק" },
  black: { hex: "#1A1A1A", labelHe: "שחור", trailHe: "שביל שחור" },
  purple: { hex: "#8E24AA", labelHe: "סגול", trailHe: "שביל סגול" },
  orange: { hex: "#F57C00", labelHe: "כתום", trailHe: "שביל כתום" },
  yellow: { hex: "#E6B800", labelHe: "צהוב", trailHe: "שביל צהוב" },
  other: { hex: "#795548", labelHe: "מסומן", trailHe: "שביל מסומן" },
};

/** The order of TRAIL_COLORS keys. Must match PALETTE in pipeline/trails.py. */
export const TRAIL_COLOR_ORDER: TrailColorKey[] =
  ["red", "blue", "green", "black", "purple", "orange", "yellow", "other"];

/** Israel National Trail: white, blue and orange stripes in the field. */
export const INT_TRAIL = {
  blue: "#1565C0",
  orange: "#FF8F00",
  labelHe: "שביל ישראל",
};

/** Trails without markings, from the basemap's paths. */
export const UNMARKED = { hex: "#6E6E6E", labelHe: "שביל לא מסומן" };

/** Streams: a light sky blue, never the blue of a blue-marked trail, with
 *  names in dark blue. Blue stays clear with red/green colour blindness. */
export const STREAM = { hex: "#0288D1", text: "#01579B", labelHe: "נחל" };

/** Cemeteries: grey, not the green of parks, so they are a landmark. */
export const CEMETERY = { hex: "#BDBDBD", labelHe: "בית קברות" };

/** White outline drawn under every marked trail, so it stands out. */
export const TRAIL_CASING = "#FFFFFF";

/** The route Grandpa chose: thick yellow line with a black outline, above the
 *  trails. Yellow and black stay clear with red/green colour blindness, and
 *  the outline keeps it apart from yellow-marked trails. */
export const MY_ROUTE = { hex: "#FFE500", casing: "#000000", labelHe: "המסלול שלי" };

/** A point the family added for Grandpa ("הנקודות שלי"). */
export const MY_POINT = {
  hex: "#FFB300",
  labelHe: "נקודה שלי",
  sentenceHe: "נקודה שבני המשפחה הוסיפו בשבילך.",
  svg: (size: number) => `<svg viewBox="0 0 32 32" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg"><path d="M16 2l4.2 9 9.8 1.1-7.3 6.6 2.1 9.7L16 23.5 7.2 28.4l2.1-9.7L2 12.1 11.8 11z" fill="#FFB300" stroke="#5D4037" stroke-width="2" stroke-linejoin="round"/></svg>`,
};

/** Contour lines (קווי גובה) and hill shading (CLAUDE.md 6.4). */
export const CONTOURS = {
  hex: "#A1887F",
  indexHex: "#795548",
  labelHex: "#4E342E",
  intervalM: 20,
  labelHe: "קווי גובה",
  sentenceHe: "קווים חומים דקים: כל קו מחבר מקומות באותו גובה, 20 מטר בין קו לקו. הקו העבה כל 100 מטר, והמספר עליו הוא הגובה. כשהקווים צפופים, השטח תלול.",
};
export const HILLSHADE = {
  shadow: "#4A3F35",
  highlight: "#FFFFFF",
  accent: "#6D5D4D",
  labelHe: "הצללת הרים",
  sentenceHe: "צל אפור על המפה מראה הרים ועמקים, כאילו השמש מאירה מצפון-מערב.",
};
/** Line of the elevation profile chart (one series). */
export const PROFILE = { hex: "#6D4C41" };

/** Grandpa's position. */
export const ME = { hex: "#1E6FFF", accuracyFill: "rgba(30,111,255,0.15)", labelHe: "אתה כאן" };

/** Points of interest (CLAUDE.md 6.3). The first eight came first; the
 *  landmarks after them were asked for by the family (14 Dec 2026) to help
 *  Grandpa find his way. Must match pipeline/poi_kinds.py. Icons differ by
 *  shape, not only by colour. */
export type PoiKind =
  | "spring" | "viewpoint" | "drinking_water" | "parking"
  | "peak" | "cave" | "ruins" | "camp"
  | "cemetery" | "tomb" | "worship" | "memorial" | "water_tower"
  | "tower" | "fuel" | "well" | "waterfall" | "shelter";

export interface PoiType {
  labelHe: string;
  sentenceHe: string;
  minzoom: number;
  color: string;
  /** SVG path data drawn in white on a coloured circle, 24x24 box. */
  path: string;
}

export const POI_TYPES: Record<PoiKind, PoiType> = {
  spring: {
    labelHe: "מעיין", sentenceHe: "מעיין. לא תמיד יש בו מים, ולא תמיד אפשר לשתות מהם.",
    minzoom: 13, color: "#0277BD",
    path: "M12 3c3 4.5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6.5 6-11z",
  },
  viewpoint: {
    labelHe: "תצפית", sentenceHe: "נקודת תצפית.",
    minzoom: 13, color: "#6A1B9A",
    path: "M12 6C7 6 3.5 9.5 2 12c1.5 2.5 5 6 10 6s8.5-3.5 10-6c-1.5-2.5-5-6-10-6zm0 9.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z",
  },
  drinking_water: {
    labelHe: "מי שתייה", sentenceHe: "ברז מי שתייה.",
    minzoom: 14, color: "#00838F",
    path: "M5 6h9v3h3a2 2 0 0 1 2 2v3h-3v-2h-2v1H5zM17.5 16c.8 1.2 1.5 2.2 1.5 3a1.5 1.5 0 0 1-3 0c0-.8.7-1.8 1.5-3z",
  },
  parking: {
    labelHe: "חניה", sentenceHe: "חניה לרכב.",
    minzoom: 14, color: "#1565C0",
    path: "M7 4h6a5 5 0 0 1 0 10h-3v6H7zm3 3v4h3a2 2 0 0 0 0-4z",
  },
  peak: {
    labelHe: "פסגה", sentenceHe: "פסגה. המספר לידה הוא הגובה במטרים מעל פני הים.",
    minzoom: 12, color: "#5D4037",
    path: "M12 4l9 16H3z",
  },
  cave: {
    labelHe: "מערה", sentenceHe: "פתח של מערה. לא להיכנס בלי פנס וליווי.",
    minzoom: 14, color: "#424242",
    path: "M3 20c0-8 4-14 9-14s9 6 9 14h-5c0-4-1.8-7-4-7s-4 3-4 7z",
  },
  ruins: {
    labelHe: "עתיקות", sentenceHe: "אתר עתיקות או חורבה.",
    minzoom: 14, color: "#8D6E63",
    path: "M4 20h16v-2H4zM6 17h3V8H6zm4.5 0h3V8h-3zM15 17h3V8h-3zM4 7h16L12 3z",
  },
  camp: {
    labelHe: "חניון", sentenceHe: "חניון לילה או חניון פיקניק.",
    minzoom: 14, color: "#2E7D32",
    path: "M12 4l9 16h-6l-3-6-3 6H3z",
  },
  cemetery: {
    labelHe: "בית קברות", sentenceHe: "בית קברות. טוב לדעת איפה אתה.",
    minzoom: 13, color: "#616161",
    path: "M3.5 19.5V12a2.5 2.5 0 0 1 5 0v7.5zM9.5 19.5V9a2.5 2.5 0 0 1 5 0v10.5zM15.5 19.5V12a2.5 2.5 0 0 1 5 0v7.5zM2.5 20h19v1.6h-19z",
  },
  tomb: {
    labelHe: "קבר", sentenceHe: "קבר עתיק או קבר של אדם קדוש.",
    minzoom: 14, color: "#6D4C41",
    path: "M5 18h14v2H5zM7 17v-4a5 5 0 0 1 10 0v4zM11.2 4h1.6v4h-1.6z",
  },
  worship: {
    labelHe: "בית תפילה", sentenceHe: "בית כנסת, כנסייה או מסגד.",
    minzoom: 14, color: "#5E35B1",
    path: "M12 3l7 6v11H5V9zM10 20v-5h4v5z",
  },
  memorial: {
    labelHe: "אנדרטה", sentenceHe: "אנדרטה או אתר הנצחה.",
    minzoom: 14, color: "#455A64",
    path: "M10.5 4h3l1 13h-5zM7 18h10v2.5H7z",
  },
  water_tower: {
    labelHe: "מגדל מים", sentenceHe: "מגדל מים. נראה מרחוק, טוב להתמצאות.",
    minzoom: 13, color: "#00838F",
    path: "M6 4h12v6H6zM8.2 11h1.9L9 20H7zM13.9 11h1.9L17 20h-2zM9.5 15h5v1.4h-5z",
  },
  tower: {
    labelHe: "אנטנה", sentenceHe: "אנטנה או תורן גבוה. נראה מרחוק, טוב להתמצאות.",
    minzoom: 14, color: "#37474F",
    path: "M12 3a1.6 1.6 0 1 1 0 3.2A1.6 1.6 0 0 1 12 3zM11 7h2l4.5 13h-2.2l-1-3h-4.6l-1 3H6.5zM10.4 15h3.2L12 10z",
  },
  fuel: {
    labelHe: "תחנת דלק", sentenceHe: "תחנת דלק. בדרך כלל יש שם גם שירותים ומים.",
    minzoom: 13, color: "#AD1457",
    path: "M5 4h8v16H5zM7 6v4h4V6zM14 8h2.5l2.5 3v7.5a1.5 1.5 0 0 1-3 0V13h-2v-2h3.5v-.6L15.8 10H14z",
  },
  well: {
    labelHe: "באר", sentenceHe: "באר או בור מים. לא לשתות מהמים בלי לבדוק.",
    minzoom: 14, color: "#00695C",
    path: "M5 6h14v2H5zM11 8h2v3h-2zM6 11h12v9H6zm2 2v5h8v-5z",
  },
  waterfall: {
    labelHe: "מפל", sentenceHe: "מפל מים. בקיץ הוא לרוב יבש.",
    minzoom: 13, color: "#039BE5",
    path: "M3 4h18v3H3zM7 9.5c1.1 1.6 2 2.9 2 4a2 2 0 0 1-4 0c0-1.1.9-2.4 2-4zM12 11.5c1.1 1.6 2 2.9 2 4a2 2 0 0 1-4 0c0-1.1.9-2.4 2-4zM17 9.5c1.1 1.6 2 2.9 2 4a2 2 0 0 1-4 0c0-1.1.9-2.4 2-4zM4 19.5h16v1.6H4z",
  },
  shelter: {
    labelHe: "מחסה", sentenceHe: "מבנה עם גג להסתתר מגשם או משמש.",
    minzoom: 14, color: "#795548",
    path: "M2 11l10-7 10 7v2H2zM5 13h2v7H5zM17 13h2v7h-2z",
  },
};

export const POI_ORDER: PoiKind[] =
  ["spring", "viewpoint", "drinking_water", "parking", "peak", "cave", "ruins", "camp",
    "cemetery", "tomb", "worship", "memorial", "water_tower", "tower", "fuel", "well", "waterfall", "shelter"];

/** Lane width in px at a zoom (trails with several colours draw parallel lanes). */
export const LANE_WIDTH_STOPS: [number, number][] = [[9, 1.6], [12, 3], [14, 4.5], [17, 7]];

/** Text for a way's colours, e.g. "אדום" or "אדום / ירוק". */
export function colorsLabel(colors: string, isInt: boolean): string {
  const parts = colors
    .split(";")
    .filter(Boolean)
    .map((c) => TRAIL_COLORS[c as TrailColorKey]?.labelHe ?? TRAIL_COLORS.other.labelHe);
  if (isInt) parts.unshift(INT_TRAIL.labelHe);
  return parts.join(" / ");
}
