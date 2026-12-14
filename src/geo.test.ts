import { describe, expect, it } from "vitest";
import {
  airDistanceM, bearingDeg, closesLoop, compassWord, estimateMinutes, formatDistance,
  formatDuration, lineLengthM, projectOnLine, sliceLine, type LonLat,
} from "./geo";

// Independent haversine with the same earth radius as Turf (6371008.8 m),
// written out here so the test does not reuse the code under test.
function haversine([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number {
  const r = Math.PI / 180;
  const h = Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 2 * 6371008.8 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

describe("airDistanceM", () => {
  it("one degree of latitude is about 111.2 km", () => {
    expect(airDistanceM([35, 31], [35, 32])).toBeCloseTo(111195.08, 0);
  });
  it("matches an independent haversine: Mount Tabor to Givat HaMoreh", () => {
    const tabor: LonLat = [35.3900, 32.6870];
    const moreh: LonLat = [35.3594, 32.6136];
    const d = airDistanceM(tabor, moreh);
    expect(d).toBeCloseTo(haversine(tabor, moreh), 3);
    expect(d).toBeGreaterThan(8500);
    expect(d).toBeLessThan(8700);
  });
  it("Eilat to the Hermon is about 420 km", () => {
    const d = airDistanceM([34.9519, 29.5577], [35.769, 33.307]);
    expect(d / 1000).toBeGreaterThan(415);
    expect(d / 1000).toBeLessThan(425);
  });
});

describe("lineLengthM", () => {
  it("equals the sum of its segments", () => {
    const line: LonLat[] = [[35.30, 32.60], [35.31, 32.61], [35.33, 32.61], [35.33, 32.64]];
    let sum = 0;
    for (let i = 0; i < line.length - 1; i++) sum += haversine(line[i], line[i + 1]);
    expect(lineLengthM(line)).toBeCloseTo(sum, 3);
  });
  it("is zero for a single point", () => {
    expect(lineLengthM([[35, 32]])).toBe(0);
  });
});

describe("sliceLine", () => {
  const line: LonLat[] = [[35.0, 32.0], [35.0, 32.1], [35.1, 32.1]];
  it("cuts the line between two points on it", () => {
    const part = sliceLine(line, [35.0, 32.05], [35.05, 32.1]);
    const coords = part.geometry.coordinates as LonLat[];
    const len = lineLengthM(coords);
    const expected = haversine([35.0, 32.05], [35.0, 32.1]) + haversine([35.0, 32.1], [35.05, 32.1]);
    expect(len).toBeCloseTo(expected, 0);
  });
});

describe("projectOnLine", () => {
  const line: LonLat[] = [[35.0, 32.0], [35.0, 32.1]];
  it("finds the distance along and off the line", () => {
    const p = projectOnLine(line, [35.001, 32.05]);
    expect(p.alongM).toBeCloseTo(haversine([35.0, 32.0], [35.0, 32.05]), -1);
    expect(p.offLineM).toBeGreaterThan(90);
    expect(p.offLineM).toBeLessThan(100);
  });
});

describe("bearing and compass words", () => {
  it("north is 0 and east is 90", () => {
    expect(bearingDeg([35, 32], [35, 33])).toBeCloseTo(0, 5);
    expect(bearingDeg([35, 32], [35.1, 32])).toBeCloseTo(90, 0);
  });
  it("words for the eight directions", () => {
    expect(compassWord(0)).toBe("צפון");
    expect(compassWord(45)).toBe("צפון-מזרח");
    expect(compassWord(90)).toBe("מזרח");
    expect(compassWord(135)).toBe("דרום-מזרח");
    expect(compassWord(180)).toBe("דרום");
    expect(compassWord(225)).toBe("דרום-מערב");
    expect(compassWord(270)).toBe("מערב");
    expect(compassWord(315)).toBe("צפון-מערב");
    expect(compassWord(360)).toBe("צפון");
    expect(compassWord(-90)).toBe("מערב");
  });
  it("boundaries go clockwise, just below stays", () => {
    expect(compassWord(22.4999)).toBe("צפון");
    expect(compassWord(22.5)).toBe("צפון-מזרח");
    expect(compassWord(67.4999)).toBe("צפון-מזרח");
    expect(compassWord(67.5)).toBe("מזרח");
    expect(compassWord(337.4999)).toBe("צפון-מערב");
    expect(compassWord(337.5)).toBe("צפון");
  });
});

describe("formatDistance", () => {
  it("always has a unit", () => {
    expect(formatDistance(4)).toBe("פחות מ-10 מטר");
    expect(formatDistance(347)).toBe("350 מטר");
    expect(formatDistance(994)).toBe("990 מטר");
    expect(formatDistance(1000)).toBe("1.0 ק״מ");
    expect(formatDistance(1849)).toBe("1.8 ק״מ");
    expect(formatDistance(7349)).toBe("7.3 ק״מ");
    expect(formatDistance(123_456)).toBe("123 ק״מ");
  });
});

describe("walking time", () => {
  it("distance at pace plus 10 minutes per 100 m climb, in quarter hours", () => {
    // 6 km at 4 km/h = 90 min, + 200 m climb = 20 min -> 110 -> 105 (nearest quarter)
    expect(estimateMinutes(6000, 200, 4)).toBe(105);
    // 2.6 km at 3 km/h = 52 min -> 45
    expect(estimateMinutes(2600, 0, 3)).toBe(45);
    // 9 km at 4 km/h = 135 min exactly
    expect(estimateMinutes(9000, 0, 4)).toBe(135);
    // very short: at least a quarter hour
    expect(estimateMinutes(100, 0, 4)).toBe(15);
  });
  it("in words, always 'בערך'", () => {
    expect(formatDuration(15)).toBe("בערך רבע שעה");
    expect(formatDuration(30)).toBe("בערך חצי שעה");
    expect(formatDuration(45)).toBe("בערך שלושת רבעי שעה");
    expect(formatDuration(60)).toBe("בערך שעה");
    expect(formatDuration(75)).toBe("בערך שעה ורבע");
    expect(formatDuration(135)).toBe("בערך שעתיים ורבע");
    expect(formatDuration(180)).toBe("בערך 3 שעות");
    expect(formatDuration(285)).toBe("בערך 4 שעות ושלושת רבעי");
  });
});

describe("closesLoop", () => {
  it("3+ points whose last is within 50 m of the first", () => {
    expect(closesLoop([[35.38, 32.68], [35.39, 32.68], [35.3801, 32.6801]])).toBe(true);
  });
  it("two points are never a loop, even the same point twice", () => {
    expect(closesLoop([[35.38, 32.68], [35.38, 32.68]])).toBe(false);
  });
  it("the last point 200 m from the first is not a loop", () => {
    expect(closesLoop([[35.38, 32.68], [35.39, 32.68], [35.38, 32.6818]])).toBe(false);
  });
});
