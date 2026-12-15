import { describe, expect, it } from "vitest";
import { nearestHikes, orientHike, seedWaypoints, type Hike } from "./hikes";
import type { LonLat } from "./geo";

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

describe("a hike from where Grandpa is", () => {
  const line: LonLat[] = [[35.0, 32.0], [35.01, 32.0], [35.02, 32.0], [35.03, 32.0]];

  it("a hike from point to point starts at the end nearer Grandpa", () => {
    expect(orientHike(line, false, [35.031, 32.0])[0]).toEqual([35.03, 32.0]);
    expect(orientHike(line, false, [34.999, 32.0])[0]).toEqual([35.0, 32.0]);
  });

  it("a loop starts at its point nearest Grandpa and still closes", () => {
    const ring: LonLat[] = [[35.0, 32.0], [35.01, 32.0], [35.01, 32.01], [35.0, 32.01], [35.0, 32.0]];
    const out = orientHike(ring, true, [35.011, 32.011]);
    expect(out[0]).toEqual([35.01, 32.01]);
    expect(out[out.length - 1]).toEqual([35.01, 32.01]);
    expect(out).toHaveLength(5);
  });

  it("points spread evenly by distance, about one a kilometre, at most six", () => {
    const long: LonLat[] = Array.from({ length: 101 }, (_, i) => [35 + i * 0.0005, 32.0] as LonLat); // ~4.7 km
    const s5 = seedWaypoints(long, false);
    expect(s5.at[0]).toBe(0);
    expect(s5.at[s5.at.length - 1]).toBe(100);
    expect(s5.at.length).toBeGreaterThanOrEqual(5);
    expect(s5.at.length).toBeLessThanOrEqual(6);
    s5.at.forEach((k, i) => expect(s5.waypoints[i]).toEqual(long[k]));
    const gaps = s5.at.slice(1).map((k, i) => k - s5.at[i]);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(2);
    expect(seedWaypoints(long.slice(0, 15), false).at).toEqual([0, 14]); // short: its two ends
    expect(seedWaypoints(long.slice(0, 15), true).at).toHaveLength(3); // a loop: at least three
  });
});
