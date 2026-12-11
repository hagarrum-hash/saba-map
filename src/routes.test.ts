// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { lineLengthM } from "./geo";
import { parseGpx } from "./routes";

const GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><name>הר תבור</name><trkseg>
    <trkpt lat="32.6800" lon="35.3800"><ele>100</ele></trkpt>
    <trkpt lat="32.6830" lon="35.3830"><ele>150</ele></trkpt>
    <trkpt lat="32.6850" lon="35.3870"><ele>148</ele></trkpt>
    <trkpt lat="32.6870" lon="35.3900"><ele>250</ele></trkpt>
  </trkseg></trk>
</gpx>`;

describe("parseGpx", () => {
  it("reads name, line, length and climb", () => {
    const r = parseGpx(GPX, "x.gpx");
    expect(r.name).toBe("הר תבור");
    expect(r.coords).toHaveLength(4);
    expect(r.coords[0]).toEqual([35.38, 32.68]);
    expect(r.lengthM).toBeCloseTo(lineLengthM(r.coords), 6);
    // climbs: 100->150 (+50), dip to 148 is below 3 m noise, 148->250 (+102)
    expect(r.ascentM).toBe(152);
  });
  it("uses the file name when the track has none", () => {
    const r = parseGpx(GPX.replace("<name>הר תבור</name>", ""), "מסלול בוקר.gpx");
    expect(r.name).toBe("מסלול בוקר");
  });
  it("rejects a file without a track", () => {
    expect(() => parseGpx(`<gpx xmlns="http://www.topografix.com/GPX/1/1"></gpx>`, "a.gpx")).toThrow();
  });
});
