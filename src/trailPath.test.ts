import { describe, expect, it } from "vitest";
import { airDistanceM, lineLengthM, type LonLat } from "./geo";
import { pathAlongLines } from "./trailPath";

// An L-shaped trail, cut into two pieces at a "tile edge" (shared vertex).
const pieceA: LonLat[] = [[35.30, 32.60], [35.30, 32.61], [35.30, 32.62]];
const pieceB: LonLat[] = [[35.30, 32.62], [35.31, 32.62], [35.32, 32.62]];

describe("pathAlongLines", () => {
  it("follows the trail around the corner, across pieces", () => {
    const from: LonLat = [35.3001, 32.605];
    const to: LonLat = [35.315, 32.6201];
    const p = pathAlongLines([pieceA, pieceB], from, to)!;
    expect(p).not.toBeNull();
    const expected = airDistanceM([35.30, 32.605], [35.30, 32.62]) + airDistanceM([35.30, 32.62], [35.315, 32.62]);
    expect(p.lengthM).toBeCloseTo(expected, -1);
    // Along the trail is longer than the straight line.
    expect(p.lengthM).toBeGreaterThan(airDistanceM(from, to));
    expect(lineLengthM(p.coords)).toBeCloseTo(p.lengthM, -1);
  });

  it("works when both points are on the same segment", () => {
    const p = pathAlongLines([pieceA], [35.30, 32.601], [35.30, 32.604])!;
    expect(p.lengthM).toBeCloseTo(airDistanceM([35.30, 32.601], [35.30, 32.604]), 0);
  });

  it("returns null when a point is far from the trail", () => {
    expect(pathAlongLines([pieceA, pieceB], [35.35, 32.60], [35.31, 32.62])).toBeNull();
  });

  it("returns null when the pieces do not connect", () => {
    const apart: LonLat[] = [[35.40, 32.62], [35.41, 32.62]];
    expect(pathAlongLines([pieceA, apart], [35.30, 32.605], [35.405, 32.62])).toBeNull();
  });
});
