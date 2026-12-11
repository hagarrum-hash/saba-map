import { describe, expect, it } from "vitest";
import { niceScale, scaleLabel } from "./scale";

describe("niceScale", () => {
  it("picks the largest round length that fits", () => {
    expect(niceScale(730, 150)).toEqual({ meters: 500, px: Math.round((150 * 500) / 730) });
    expect(niceScale(2400, 150).meters).toBe(2000);
    expect(niceScale(99, 150).meters).toBe(50);
  });
  it("bar length is proportional to the distance it shows", () => {
    const s = niceScale(1234, 140);
    expect(s.px / 140).toBeCloseTo(s.meters / 1234, 2);
  });
  it("labels always carry a unit", () => {
    expect(scaleLabel(200)).toBe("200 מטר");
    expect(scaleLabel(2000)).toBe("2 ק״מ");
  });
});
