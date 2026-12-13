import { describe, expect, it } from "vitest";
import { validateStyleMin } from "@maplibre/maplibre-gl-style-spec";
import { buildStyle, scaleSize } from "./mapStyle";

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
