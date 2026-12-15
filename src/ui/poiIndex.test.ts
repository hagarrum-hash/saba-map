import { describe, expect, it } from "vitest";
import { sourceLine } from "./poiIndex";

describe("where a point's text comes from", () => {
  it("a Wikipedia text names its article, that it was shortened, and the licence", () => {
    const s = sourceLine("wiki", "הר תבור");
    expect(s).toContain("„הר תבור”");
    expect(s).toContain("ויקיפדיה העברית");
    expect(s).toContain("בקיצור");
    expect(s).toContain("CC BY-SA 4.0");
  });
  it("OpenStreetMap, or nothing", () => {
    expect(sourceLine("osm", "")).toContain("OpenStreetMap");
    expect(sourceLine("", "")).toBe("");
  });
});
