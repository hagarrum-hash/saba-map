import { describe, expect, it } from "vitest";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { buildStyle, scaleSize } from "./mapStyle";
import { CEMETERY, POI_TYPES, STREAM, TRAIL_COLORS } from "./legend";

describe("map style", () => {
  // Production has all four sources; one invalid layer would reject the whole
  // style and leave a blank map, so validate the complete style here.
  it("is valid with basemap, trails and points of interest", () => {
    const style = buildStyle({
      base: "https://example.github.io/saba-map",
      basemap: "pmtiles://basemap.pmtiles",
      trails: "pmtiles://trails.pmtiles",
      pois: "pmtiles://pois.pmtiles",
      elevation: "pmtiles://elevation.pmtiles",
      contours: "pmtiles://contours.pmtiles",
    });
    const errors = validateStyleMin(style as never);
    expect(errors.map((e) => e.message)).toEqual([]);
    const ids = style.layers.map((l) => l.id);
    for (const id of ["trail-casing", "trail-lane-1", "trail-int-blue", "trail-labels", "pois", "my-route", "measure-line", "hillshade", "contours", "contour-labels"]) {
      expect(ids).toContain(id);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("the route is yellow with a black outline, above the trails", () => {
    const style = buildStyle({ base: "https://x/saba-map", basemap: "pmtiles://basemap.pmtiles", trails: "pmtiles://trails.pmtiles" });
    const ids = style.layers.map((l) => l.id);
    const casing = style.layers.find((l) => l.id === "my-route-casing") as any;
    const route = style.layers.find((l) => l.id === "my-route") as any;
    expect(casing).toBeDefined();
    expect(ids.indexOf("my-route-casing")).toBeGreaterThan(ids.indexOf("trail-lane-1"));
    expect(ids.indexOf("my-route")).toBeGreaterThan(ids.indexOf("my-route-casing"));
    expect(route.paint["line-color"]).toBe("#FFE500");
    expect(casing.paint["line-color"]).toBe("#000000");
    // [interpolate, [linear], [zoom], z1, w1, 14, w14, ...]: the width at zoom 14.
    const at14 = (e: any[]) => e[e.indexOf(14, 3) + 1] as number;
    expect(at14(casing.paint["line-width"])).toBeGreaterThan(at14(route.paint["line-width"]));
    expect(at14(route.paint["line-width"])).toBeGreaterThan(14);
  });

  it("streams, names and cemeteries show early", () => {
    const style = buildStyle({ base: "https://x/saba-map", basemap: "pmtiles://basemap.pmtiles", trails: "pmtiles://trails.pmtiles", pois: "pmtiles://pois.pmtiles" });
    const layer = (id: string) => style.layers.find((l) => l.id === id) as any;
    expect(layer("water_stream").minzoom).toBe(11);
    expect(layer("water_stream").paint["line-color"]).toBe(STREAM.hex);
    expect(STREAM.hex).not.toBe(TRAIL_COLORS.blue.hex); // never taken for a blue trail
    // Wide enough for an elderly eye, already at zoom 11.
    const w = layer("water_stream").paint["line-width"];
    expect(w[w.indexOf(11, 3) + 1]).toBeGreaterThanOrEqual(1.5);
    expect(w[w.indexOf(14, 3) + 1]).toBeGreaterThanOrEqual(3);
    expect(layer("water_waterway_label").minzoom).toBe(12);
    expect(layer("water_waterway_label").paint["text-color"]).toBe(STREAM.text);
    expect(layer("roads_labels_minor").minzoom).toBe(13);
    expect(layer("trail-labels").minzoom).toBe(12);
    const poiText = layer("pois").layout["text-field"];
    expect(poiText[0]).toBe("step");
    expect(poiText[3]).toBe(13); // names from zoom 13
    const cem = layer("landuse_cemetery");
    expect(cem.filter).toEqual(["==", "kind", "cemetery"]);
    expect(cem.paint["fill-color"]).toBe(CEMETERY.hex);
    expect(JSON.stringify(layer("landuse_park").paint["fill-color"])).not.toContain("cemetery");
  });

  it("our own streams from zoom 11 replace the basemap's", () => {
    const style = buildStyle({ base: "https://x/saba-map", basemap: "pmtiles://basemap.pmtiles", trails: "pmtiles://trails.pmtiles", streams: "pmtiles://streams.pmtiles" });
    expect(validateStyleMin(style as never).map((e) => e.message)).toEqual([]);
    const ids = style.layers.map((l) => l.id);
    const line = style.layers.find((l) => l.id === "streams-line") as any;
    const label = style.layers.find((l) => l.id === "streams-label") as any;
    expect(line.minzoom).toBe(11);
    expect(line.paint["line-color"]).toBe(STREAM.hex);
    expect(label.minzoom).toBe(11);
    expect(label.paint["text-color"]).toBe(STREAM.text);
    expect(ids).not.toContain("water_stream");
    expect(ids).not.toContain("water_waterway_label");
    expect(ids.indexOf("streams-line")).toBeLessThan(ids.indexOf("trail-lane-1")); // trails on top
  });

  it("springs and viewpoints win over landmarks when icons collide; rivers are drawn once", () => {
    const style = buildStyle({ base: "https://x/saba-map", basemap: "pmtiles://basemap.pmtiles", pois: "pmtiles://pois.pmtiles", streams: "pmtiles://streams.pmtiles" });
    const pois = style.layers.find((l) => l.id === "pois") as any;
    const key = pois.layout["symbol-sort-key"]; // ["match", ["get","kind"], k1, v1, ...]
    const at = (k: string) => key[key.indexOf(k) + 1];
    expect(at("spring")).toBeLessThan(at("tower"));
    expect(at("viewpoint")).toBeLessThan(at("fuel"));
    expect(POI_TYPES.tower.minzoom).toBeGreaterThanOrEqual(14);
    const ids = style.layers.map((l) => l.id);
    expect(ids).toContain("water_river"); // the basemap's rivers, from zoom 9
    expect((style.layers.find((l) => l.id === "water_river") as any).paint["line-color"]).toBe(STREAM.hex);
    const line = style.layers.find((l) => l.id === "streams-line") as any;
    expect(line.filter).toEqual(["==", ["get", "kind"], "stream"]); // ours: streams only
  });

  it("is valid with the basemap only", () => {
    const style = buildStyle({ base: "https://x/saba-map", basemap: "pmtiles://basemap.pmtiles" });
    expect(validateStyleMin(style as never).map((e) => e.message)).toEqual([]);
  });

  it("all text uses the shipped fonts", () => {
    const style = buildStyle({ base: "https://x", basemap: "pmtiles://b", trails: "pmtiles://t", pois: "pmtiles://p" });
    const fonts = new Set<string>();
    const walk = (v: unknown) => {
      if (typeof v === "string" && v.startsWith("Noto Sans")) fonts.add(v);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    style.layers.forEach(walk);
    expect([...fonts].sort()).toEqual(["Noto Sans Medium", "Noto Sans Regular"]);
  });

  it("scales sizes inside zoom expressions", () => {
    expect(scaleSize(10, 1.5)).toBe(15);
    expect(scaleSize(["interpolate", ["linear"], ["zoom"], 3, 10, 10, 12], 2))
      .toEqual(["interpolate", ["linear"], ["zoom"], 3, 20, 10, 24]);
    expect(scaleSize(["step", ["zoom"], 8, 12, 10], 2)).toEqual(["step", ["zoom"], 16, 12, 20]);
  });
});
