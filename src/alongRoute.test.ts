import { describe, expect, it } from "vitest";
import type { LonLat } from "./geo";
import { pointsAlong, type PoiRow } from "./alongRoute";

// A route straight east, about 94 m between coordinates, 2 km long.
const route: LonLat[] = Array.from({ length: 22 }, (_, i) => [35 + i * 0.001, 32.7]);
const row = (name: string, kind: string, lon: number, lat: number, desc = ""): PoiRow => [name, kind, lon, lat, desc, ""];

describe("points along a route", () => {
  it("lists named points near the route, in walking order, with the distance along it", () => {
    const rows = [
      row("תצפית", "viewpoint", 35.015, 32.7005), // ~55 m north, 1.4 km along
      row("מעיין", "spring", 35.003, 32.6996), // ~45 m south, 280 m along
      row("רחוק", "ruins", 35.010, 32.705), // ~550 m away
    ];
    const out = pointsAlong(route, rows);
    expect(out.map((p) => p.name)).toEqual(["מעיין", "תצפית"]);
    expect(out[0].alongM).toBeGreaterThan(250);
    expect(out[0].alongM).toBeLessThan(320);
    expect(out[1].alongM).toBeGreaterThan(1350);
    expect(out[1].alongM).toBeLessThan(1450);
  });

  it("at most 12: the most notable kinds stay", () => {
    const rows: PoiRow[] = [];
    for (let i = 0; i < 15; i++) rows.push(row(`חניה ${i}`, "parking", 35.001 + i * 0.001, 32.7003));
    rows.push(row("מעיין", "spring", 35.020, 32.7003));
    const out = pointsAlong(route, rows);
    expect(out).toHaveLength(12);
    expect(out.some((p) => p.name === "מעיין")).toBe(true);
    expect(out.map((p) => p.alongM)).toEqual([...out.map((p) => p.alongM)].sort((a, b) => a - b));
  });

  it("is quick with a long route through a town full of named points", () => {
    // 3000 route points zigzagging over 6 km; 2000 named points in its box.
    const long: LonLat[] = Array.from({ length: 3000 }, (_, i) => [35 + i * 0.00002, 32.7 + ((i % 200) < 100 ? i % 100 : 100 - (i % 100)) * 0.0002]);
    const many: PoiRow[] = Array.from({ length: 2000 }, (_, i) => row(`בית כנסת ${i}`, "worship", 35 + (i % 50) * 0.0012, 32.7 + Math.floor(i / 50) * 0.0005));
    const t0 = performance.now();
    const out = pointsAlong(long, many);
    expect(performance.now() - t0).toBeLessThan(400);
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThanOrEqual(12);
  });

  it("an out-and-back route lists a point once", () => {
    const back = [...route, ...[...route].reverse().slice(1)];
    expect(pointsAlong(back, [row("מעיין", "spring", 35.005, 32.7003)])).toHaveLength(1);
  });
});
