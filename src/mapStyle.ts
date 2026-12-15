// Builds the MapLibre style: Protomaps basemap (Hebrew labels, simplified for
// Grandpa) plus our trail, route and point layers. All colours come from
// legend.ts.
import { layers as basemapLayers, namedFlavor } from "@protomaps/basemaps";
import type {
  ExpressionSpecification, LayerSpecification, StyleSpecification,
} from "maplibre-gl";
import { RANK } from "./alongRoute";
import {
  CEMETERY, CONTOURS, HILLSHADE, INT_TRAIL, LANE_WIDTH_STOPS, MY_ROUTE, POI_ORDER, POI_TYPES, STREAM,
  TRAIL_CASING, TRAIL_COLORS, TRAIL_COLOR_ORDER, UNMARKED,
} from "./legend";

export const FONT_REGULAR = "Noto Sans Regular";
export const FONT_BOLD = "Noto Sans Medium";

/** Map labels are bigger than Protomaps' defaults. */
const TEXT_SCALE = 1.35;

/** Basemap layers that only add clutter for Grandpa. */
const DROP = new Set(["pois", "address_label", "roads_oneway", "earth_label_islands"]);

export interface StyleUrls {
  /** Without trailing slash, e.g. https://x.github.io/saba-map */
  base: string;
  basemap: string;
  trails?: string;
  /** Our own streams and rivers (pipeline/streams.py), from zoom 11. */
  streams?: string;
  pois?: string;
  elevation?: string;
  contours?: string;
}

type Expr = ExpressionSpecification;
type Value = unknown;

/** Multiply sizes inside a (possibly zoom-dependent) size expression. */
export function scaleSize(v: Value, f: number): Value {
  if (typeof v === "number") return Math.round(v * f * 10) / 10;
  if (!Array.isArray(v)) return v;
  const [op] = v;
  if (op === "interpolate") {
    const out: Value[] = v.slice(0, 3);
    for (let i = 3; i < v.length; i += 2) out.push(v[i], scaleSize(v[i + 1], f));
    return out;
  }
  if (op === "step") {
    const out: Value[] = [v[0], v[1], scaleSize(v[2], f)];
    for (let i = 3; i < v.length; i += 2) out.push(v[i], scaleSize(v[i + 1], f));
    return out;
  }
  if (op === "case") {
    const out: Value[] = [op];
    for (let i = 1; i < v.length - 1; i += 2) out.push(v[i], scaleSize(v[i + 1], f));
    out.push(scaleSize(v[v.length - 1], f));
    return out;
  }
  if (op === "match") {
    const out: Value[] = [op, v[1]];
    for (let i = 2; i < v.length - 1; i += 2) out.push(v[i], scaleSize(v[i + 1], f));
    out.push(scaleSize(v[v.length - 1], f));
    return out;
  }
  return ["*", v, f];
}

/** Replace every font stack with ours (only Regular and Medium are shipped). */
function replaceFonts(v: Value): Value {
  if (typeof v === "string") {
    if (v === "Noto Sans Italic" || v.startsWith("Noto Sans Devanagari")) return FONT_REGULAR;
    return v;
  }
  if (Array.isArray(v)) return v.map(replaceFonts);
  if (v && typeof v === "object") {
    const out: Record<string, Value> = {};
    for (const [k, x] of Object.entries(v)) out[k] = replaceFonts(x);
    return out;
  }
  return v;
}

function simplifyBasemap(src: LayerSpecification[]): LayerSpecification[] {
  const out: LayerSpecification[] = [];
  for (const layer of src) {
    if (DROP.has(layer.id)) continue;
    const l = replaceFonts(structuredClone(layer)) as LayerSpecification;
    if (l.type === "symbol" && l.layout) {
      if (l.layout["text-size"] !== undefined) {
        l.layout["text-size"] = scaleSize(l.layout["text-size"], TEXT_SCALE) as never;
      }
      l.paint = { ...(l.paint ?? {}) };
      if (l.paint["text-halo-width"] !== undefined) l.paint["text-halo-width"] = 2;
    }
    // Unmarked paths and tracks: grey dashed line (CLAUDE.md 6.1).
    if (l.id === "roads_other" || l.id === "roads_bridges_other") {
      l.paint = {
        "line-color": UNMARKED.hex,
        "line-width": ["interpolate", ["linear"], ["zoom"], 12, 1.2, 14, 2, 17, 3.5],
        "line-dasharray": [2.5, 1.5],
      };
      l.minzoom = 12;
    }
    // Streams from zoom 11 (the basemap waits for 14 and draws a hairline).
    if (l.id === "water_stream") {
      l.minzoom = 11;
      l.paint = { "line-color": STREAM.hex, "line-width": ["interpolate", ["linear"], ["zoom"], 11, 1.5, 14, 3, 17, 4.5] };
    }
    // Rivers in the same blue as the streams, wider.
    if (l.id === "water_river") {
      l.paint = { "line-color": STREAM.hex, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 1.5, 12, 3, 15, 5, 17, 7] };
    }
    if (l.id === "water_waterway_label") {
      l.minzoom = 12;
      l.layout = { ...l.layout, "text-font": [FONT_BOLD], "text-size": ["interpolate", ["linear"], ["zoom"], 12, 15, 16, 19] };
      l.paint = { ...l.paint, "text-color": STREAM.text, "text-halo-color": "#FFFFFF", "text-halo-width": 2.5 };
    }
    // Street and path names from zoom 13 (the basemap waits for 15).
    if (l.id === "roads_labels_minor") l.minzoom = 13;
    // A cemetery is a landmark, not a park: its own grey layer below.
    if (l.id === "landuse_park" && l.type === "fill") {
      l.filter = (l.filter as Value[]).filter((x) => x !== "cemetery") as never;
      l.paint = JSON.parse(JSON.stringify(l.paint).replace(/,"cemetery"|"cemetery",/g, ""));
      out.push(l, {
        id: "landuse_cemetery", type: "fill", source: l.source, "source-layer": "landuse",
        filter: ["==", "kind", "cemetery"],
        paint: { "fill-color": CEMETERY.hex, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 9, 0, 11, 1] },
      } as LayerSpecification);
      continue;
    }
    out.push(l);
  }
  return out;
}

/** Zoom-interpolated value: f(laneWidth) at each lane-width stop. */
function byLane(f: (w: number) => Value): Expr {
  const e: Value[] = ["interpolate", ["linear"], ["zoom"]];
  for (const [z, w] of LANE_WIDTH_STOPS) e.push(z, f(w));
  return e as Expr;
}

function colorMatch(prop: string): Expr {
  const e: Value[] = ["match", ["get", prop]];
  for (const k of TRAIL_COLOR_ORDER) e.push(k, TRAIL_COLORS[k].hex);
  e.push(TRAIL_COLORS.other.hex);
  return e as Expr;
}

function labelMatch(prop: string): Expr {
  const e: Value[] = ["match", ["get", prop]];
  for (const k of TRAIL_COLOR_ORDER) e.push(k, TRAIL_COLORS[k].labelHe);
  e.push(TRAIL_COLORS.other.labelHe);
  return e as Expr;
}

export const TRAIL_MINZOOM = 9;
export const TRAIL_LAYER_IDS = ["trail-casing", "trail-lane-1", "trail-lane-2", "trail-lane-3", "trail-int-blue", "trail-int-orange"];

/** Line layers of the marked trails. `sourceLayer` is "trails" for the
 *  PMTiles source; tests pass undefined to use a GeoJSON source instead. */
export function trailLineLayers(source: string, sourceLayer?: string): LayerSpecification[] {
  const sl = sourceLayer ? { "source-layer": sourceLayer } : {};
  const base = { source, ...sl, minzoom: TRAIL_MINZOOM, layout: { "line-join": "round", "line-cap": "round" } } as const;
  const lanes: LayerSpecification[] = [1, 2, 3].map((k) => ({
    ...base,
    id: `trail-lane-${k}`,
    type: "line",
    filter: ["!=", ["get", `c${k}`], ""],
    paint: {
      "line-color": colorMatch(`c${k}`),
      "line-width": byLane((w) => w),
      "line-offset": byLane((w) => ["*", ["get", `o${k}`], w]),
    },
  }) as LayerSpecification);
  return [
    {
      ...base,
      id: "trail-highlight",
      type: "line",
      filter: ["==", ["get", "rels"], "__none__"],
      paint: {
        "line-color": "#FFD400",
        "line-opacity": 0.85,
        "line-width": byLane((w) => ["+", ["*", ["get", "lanes"], w], 14]),
      },
    } as LayerSpecification,
    {
      ...base,
      id: "trail-casing",
      type: "line",
      paint: {
        "line-color": TRAIL_CASING,
        "line-width": byLane((w) => ["+", ["*", ["get", "lanes"], w], Math.max(3, w)]),
      },
    } as LayerSpecification,
    ...lanes,
    {
      ...base,
      id: "trail-int-blue",
      type: "line",
      filter: ["==", ["get", "is_int"], 1],
      paint: {
        "line-color": INT_TRAIL.blue,
        "line-width": byLane((w) => w),
        "line-offset": byLane((w) => ["*", ["get", "oi"], w]),
      },
    } as LayerSpecification,
    {
      ...base,
      id: "trail-int-orange",
      type: "line",
      filter: ["==", ["get", "is_int"], 1],
      layout: { "line-join": "round", "line-cap": "butt" },
      paint: {
        "line-color": INT_TRAIL.orange,
        "line-width": byLane((w) => w * 0.6),
        "line-offset": byLane((w) => ["*", ["get", "oi"], w]),
        "line-dasharray": [1.5, 1.5],
      },
    } as LayerSpecification,
  ];
}

/** Colour names written along the trails, for a reader who cannot tell red
 *  from green (DECISIONS.md). */
export function trailLabelLayer(source: string, sourceLayer?: string): LayerSpecification {
  const sl = sourceLayer ? { "source-layer": sourceLayer } : {};
  const second: Expr = ["case", ["!=", ["get", "c2"], ""], ["concat", " / ", labelMatch("c2")], ""];
  const third: Expr = ["case", ["!=", ["get", "c3"], ""], ["concat", " / ", labelMatch("c3")], ""];
  const colours: Expr = ["case", ["!=", ["get", "c1"], ""],
    ["concat", labelMatch("c1"), second, third], ""];
  const text: Expr = ["case",
    ["all", ["==", ["get", "is_int"], 1], ["!=", ["get", "c1"], ""]],
    ["concat", INT_TRAIL.labelHe, " / ", colours],
    ["==", ["get", "is_int"], 1], INT_TRAIL.labelHe,
    colours];
  return {
    id: "trail-labels",
    type: "symbol",
    source,
    ...sl,
    minzoom: 12,
    layout: {
      "symbol-placement": "line",
      "symbol-spacing": 260,
      "text-field": text,
      "text-font": [FONT_BOLD],
      "text-size": ["interpolate", ["linear"], ["zoom"], 12, 15, 16, 21],
      "text-max-angle": 35,
      "text-keep-upright": true,
      "text-offset": [0, 0],
      "text-padding": 4,
    },
    paint: {
      "text-color": "#111111",
      "text-halo-color": "#FFFFFF",
      "text-halo-width": 2.5,
    },
  } as LayerSpecification;
}

export function poiLayers(source: string): LayerSpecification[] {
  const minzoomExpr: Value[] = ["match", ["get", "kind"]];
  for (const k of POI_ORDER) minzoomExpr.push(k, POI_TYPES[k].minzoom);
  minzoomExpr.push(22);
  return [{
    id: "pois",
    type: "symbol",
    source,
    "source-layer": "pois",
    minzoom: 12,
    filter: [">=", ["zoom"], minzoomExpr as Expr],
    layout: {
      "icon-image": ["concat", "poi-", ["get", "kind"]],
      // When icons collide, the more useful kind stays (springs before masts).
      "symbol-sort-key": ["match", ["get", "kind"], ...RANK.flatMap((k, i) => [k, i]), RANK.length] as unknown as Expr,
      "icon-size": ["interpolate", ["linear"], ["zoom"], 12, 0.75, 16, 1],
      "icon-allow-overlap": false,
      "text-field": ["step", ["zoom"],
        ["case", ["==", ["get", "kind"], "peak"],
          ["case", ["has", "ele"], ["concat", ["to-string", ["get", "ele"]], " מ׳"], ""], ""],
        13,
        ["case",
          ["all", ["==", ["get", "kind"], "peak"], ["has", "ele"]],
          ["concat", ["coalesce", ["get", "name"], ""], "\n", ["to-string", ["get", "ele"]], " מ׳"],
          ["coalesce", ["get", "name"], ""]]],
      "text-font": [FONT_REGULAR],
      "text-size": 16,
      "text-anchor": "top",
      "text-offset": [0, 1.1],
      "text-optional": true,
      "text-max-width": 9,
    },
    paint: {
      "text-color": "#222222",
      "text-halo-color": "#FFFFFF",
      "text-halo-width": 2,
    },
  } as LayerSpecification];
}

export function buildStyle(urls: StyleUrls): StyleSpecification {
  const base = basemapLayers("protomaps", namedFlavor("light"), { lang: "he" });
  // With our own streams, the basemap's (from zoom 13 only) would be drawn twice.
  const simple = simplifyBasemap(base).filter((l) => !urls.streams || (l.id !== "water_stream" && l.id !== "water_waterway_label"));
  const firstSymbol = simple.findIndex((l) => l.type === "symbol");
  let lines = simple.slice(0, firstSymbol);
  const labels = simple.slice(firstSymbol);
  // Relief goes above land cover and water, below roads and paths (6.4).
  const relief: LayerSpecification[] = [];
  if (urls.elevation) {
    relief.push({
      id: "hillshade", type: "hillshade", source: "elevation",
      paint: {
        "hillshade-exaggeration": 0.4,
        "hillshade-shadow-color": HILLSHADE.shadow,
        "hillshade-highlight-color": HILLSHADE.highlight,
        "hillshade-accent-color": HILLSHADE.accent,
      },
    } as LayerSpecification);
  }
  if (urls.contours) {
    relief.push({
      id: "contours", type: "line", source: "contours", "source-layer": "contours", minzoom: 11,
      paint: {
        "line-color": ["case", ["==", ["get", "idx"], 1], CONTOURS.indexHex, CONTOURS.hex],
        "line-width": ["interpolate", ["linear"], ["zoom"], 11, ["case", ["==", ["get", "idx"], 1], 0.8, 0.4],
          15, ["case", ["==", ["get", "idx"], 1], 1.6, 0.8]],
        "line-opacity": 0.8,
      },
    } as LayerSpecification);
  }
  if (relief.length) {
    const at = lines.findIndex((l) => l.id.startsWith("roads_"));
    lines = [...lines.slice(0, at), ...relief, ...lines.slice(at)];
  }

  const sources: StyleSpecification["sources"] = {
    protomaps: { type: "vector", url: urls.basemap, attribution: "© OpenStreetMap contributors · Protomaps" },
    route: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
    measure: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
  };
  const ours: LayerSpecification[] = [];
  const top: LayerSpecification[] = [];
  if (urls.streams) {
    sources.streams = { type: "vector", url: urls.streams };
    ours.push({
      id: "streams-line", type: "line", source: "streams", "source-layer": "streams", minzoom: 11,
      // Rivers: the basemap draws them from zoom 9 (water_river); not twice.
      filter: ["==", ["get", "kind"], "stream"],
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": STREAM.hex,
        "line-width": ["interpolate", ["linear"], ["zoom"], 11, ["match", ["get", "kind"], "river", 2.5, 1.5],
          14, ["match", ["get", "kind"], "river", 4, 3], 17, ["match", ["get", "kind"], "river", 6, 4.5]],
      },
    } as LayerSpecification);
    top.push({
      id: "streams-label", type: "symbol", source: "streams", "source-layer": "streams", minzoom: 11,
      filter: ["has", "name"],
      layout: {
        "symbol-placement": "line", "symbol-spacing": 300,
        "text-field": ["get", "name"], "text-font": [FONT_BOLD],
        "text-size": ["interpolate", ["linear"], ["zoom"], 11, 14, 16, 19],
        "text-max-angle": 35, "text-keep-upright": true, "text-padding": 4,
      },
      paint: { "text-color": STREAM.text, "text-halo-color": "#FFFFFF", "text-halo-width": 2.5 },
    } as LayerSpecification);
  }
  if (urls.trails) {
    sources.trails = { type: "vector", url: urls.trails };
    ours.push(...trailLineLayers("trails", "trails"));
    top.push(trailLabelLayer("trails", "trails"));
  }
  // The route goes above the trails, wider than any of them (see MY_ROUTE).
  ours.push(
    {
      id: "my-route-casing",
      type: "line",
      source: "route",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": MY_ROUTE.casing,
        "line-width": ["interpolate", ["linear"], ["zoom"], 9, 10, 14, 24, 17, 32],
      },
    },
    {
      id: "my-route",
      type: "line",
      source: "route",
      layout: { "line-join": "round", "line-cap": "round" },
      paint: {
        "line-color": MY_ROUTE.hex,
        "line-width": ["interpolate", ["linear"], ["zoom"], 9, 5, 14, 16, 17, 22],
      },
    },
    {
      id: "measure-line",
      type: "line",
      source: "measure",
      filter: ["==", ["geometry-type"], "LineString"],
      paint: { "line-color": "#111111", "line-width": 4, "line-dasharray": [2, 1.5] },
    },
    {
      id: "measure-points",
      type: "circle",
      source: "measure",
      filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-color": "#111111",
        "circle-radius": 9,
        "circle-stroke-color": "#FFFFFF",
        "circle-stroke-width": 3,
      },
    },
  );
  if (urls.pois) {
    sources.pois = { type: "vector", url: urls.pois };
    top.push(...poiLayers("pois"));
  }
  if (urls.elevation) {
    sources.elevation = {
      type: "raster-dem", url: urls.elevation, encoding: "terrarium", tileSize: 512,
      attribution: "גובה: Mapterhorn (Copernicus GLO-30, ASTER GDEM)",
    };
  }
  if (urls.contours) {
    sources.contours = { type: "vector", url: urls.contours };
    top.unshift({
      id: "contour-labels", type: "symbol", source: "contours", "source-layer": "contours", minzoom: 14,
      filter: ["==", ["get", "idx"], 1],
      layout: {
        "symbol-placement": "line", "symbol-spacing": 400,
        "text-field": ["to-string", ["get", "ele"]],
        "text-font": [FONT_REGULAR], "text-size": 15, "text-max-angle": 30,
      },
      paint: { "text-color": CONTOURS.labelHex, "text-halo-color": "#FFFFFF", "text-halo-width": 2 },
    } as LayerSpecification);
  }
  return {
    version: 8,
    glyphs: `${urls.base}/fonts/{fontstack}/{range}.pbf`,
    sprite: `${urls.base}/sprites/light`,
    sources,
    layers: [...lines, ...ours, ...top, ...labels],
  };
}
