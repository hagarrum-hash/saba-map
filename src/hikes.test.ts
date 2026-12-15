import { describe, expect, it } from "vitest";
import { nearestHikes, type Hike } from "./hikes";

const hike = (id: number, lon: number, lat: number, km = 5): Hike => ({
  id, name: `טיול ${id}`, color: "red", km, loop: false, text: "", source: "",
  line: [[lon, lat], [lon + 0.01, lat]],
});

describe("ready hikes near me", () => {
  it("closest first, by the nearest point of each hike, with the distance", () => {
    const me: [number, number] = [35.0, 32.0];
    const out = nearestHikes([hike(1, 35.2, 32.0), hike(2, 35.02, 32.0), hike(3, 34.985, 32.0)], me);
    expect(out.map((h) => h.hike.id)).toEqual([3, 2, 1]); // 3 starts 1.4 km west but ends 0.5 km away
    expect(out[0].distanceM).toBeLessThan(600);
  });

  it("at most `max`, and none farther than `maxKm`", () => {
    const many = Array.from({ length: 30 }, (_, i) => hike(i, 35.0 + i * 0.01, 32.0));
    expect(nearestHikes(many, [35.0, 32.0], 15)).toHaveLength(15);
    expect(nearestHikes([hike(1, 36.0, 32.0)], [35.0, 32.0], 15, 40)).toHaveLength(0);
  });
});
