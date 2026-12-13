import { describe, expect, it } from "vitest";
import { normalize, searchPlaces, type Place } from "./placesSearch";

const PLACES: Place[] = [
  ["עין חרוד", "spring", 35.3559, 32.5496, "Ein Harod"],
  ["עין חרוד", "village", 35.3936, 32.5592, ""],
  ["גן לאומי מעין חרוד", "reserve", 35.354, 32.5491, "Ma'ayan Harod National Park"],
  ["הר תבור", "peak", 35.3900, 32.6870, "Mount Tabor"],
  ["הביצה של צפריר", "my_point", 35.36, 32.55, ""],
];

describe("place search", () => {
  it("normalizes niqqud, quotes and spaces", () => {
    expect(normalize("  עֵין  חֲרוֹד ")).toBe("עין חרוד");
    expect(normalize("נחל צלמון–מערב")).toBe("נחל צלמון מערב");
  });
  it("exact matches first, nearer first among them", () => {
    const r = searchPlaces(PLACES, "עין חרוד", [35.39, 32.56]);
    expect(r[0].name).toBe("עין חרוד");
    expect(r[0].kind).toBe("village"); // nearer of the two exact matches
    expect(r[1].kind).toBe("spring");
    expect(r[2].name).toBe("גן לאומי מעין חרוד");
    expect(r[0].distanceM).toBeLessThan(1000);
  });
  it("finds by English name and by part of a name", () => {
    expect(searchPlaces(PLACES, "tabor", null)[0].name).toBe("הר תבור");
    expect(searchPlaces(PLACES, "תבור", null)[0].kindHe).toBe("פסגה");
  });
  it("includes My points", () => {
    expect(searchPlaces(PLACES, "צפריר", null)[0].kindHe).toBe("נקודה שלי");
  });
  it("nothing for an empty query", () => {
    expect(searchPlaces(PLACES, "  ", null)).toEqual([]);
  });
});
