import { describe, expect, it } from "vitest";
import { formatItm, formatWgs84, wgs84ToItm } from "./itm";

// Reference values computed independently with pyproj 3.8 (PROJ), EPSG:4326 ->
// EPSG:2039, always_xy, on 10 Dec 2026. proj4js must agree within 1 metre.
const REFERENCE: [string, number, number, number, number][] = [
  ["ירושלים", 35.2345, 31.7767, 222303.61, 631557.92],
  ["אילת", 34.9519, 29.5577, 194982.12, 385574.28],
  ["חרמון", 35.769, 33.307, 272033.64, 801406.54],
  ["תל אביב", 34.7818, 32.0853, 179556.03, 665855.39],
  ["תבור", 35.39, 32.687, 236858.59, 732517.94],
  ["חיפה", 34.9896, 32.794, 199331.93, 744389.58],
];

describe("Israel grid (EPSG:2039)", () => {
  for (const [name, lon, lat, east, north] of REFERENCE) {
    it(`${name} matches pyproj within 1 m`, () => {
      const [e, n] = wgs84ToItm(lon, lat);
      expect(Math.abs(e - east)).toBeLessThanOrEqual(1);
      expect(Math.abs(n - north)).toBeLessThanOrEqual(1);
    });
  }
  it("formats east / north and lat, lon", () => {
    expect(formatItm(35.39, 32.687)).toBe("236859 / 732518");
    expect(formatWgs84(35.39, 32.687)).toBe("32.68700, 35.39000");
  });
});
