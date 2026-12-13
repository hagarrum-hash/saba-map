import { describe, expect, it } from "vitest";
import { estimateMinutes, lineLengthM, type LonLat } from "./geo";
import { climb, climbAhead, decodeTerrarium, Heights, profileOf, sampleLine } from "./elevation";

describe("Terrarium decoding", () => {
  it("decodes known values", () => {
    // 121.5 m: 32889.5 = 128*256 + 121 + 128/256
    const px = new Uint8Array([128, 121, 128, 255, 128, 0, 0, 255, 126, 80, 0, 255, 0, 0, 0, 255]);
    const h = decodeTerrarium(px, 2);
    expect(h[0]).toBeCloseTo(121.5, 5);
    expect(h[1]).toBe(0);
    expect(h[2]).toBe(-432); // Dead Sea: 126*256 + 80 - 32768
  });
});

// A synthetic 2x2-tile world at zoom 1 with a height that grows eastwards:
// h = global pixel x (metres), so bilinear sampling can be checked exactly.
function slopeLoader(size: number) {
  return async (_z: number, x: number, y: number) => {
    void y;
    const t = new Float32Array(size * size);
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) t[r * size + c] = x * size + c;
    return t;
  };
}

describe("Heights", () => {
  it("interpolates between pixel centres, across tile edges", async () => {
    const size = 8, z = 1;
    const hs = new Heights(slopeLoader(size), z, size);
    const n = size * 2 ** z; // 16 pixels around the world
    // Longitude of global pixel position fx (centre of pixel i is i + 0.5).
    const lonAt = (fx: number) => (fx / n) * 360 - 180;
    expect(await hs.at([lonAt(3.5), 10])).toBeCloseTo(3, 5);
    expect(await hs.at([lonAt(7.75), 10])).toBeCloseTo(7.25, 5); // tile 0 / tile 1 edge
    expect(await hs.at([lonAt(8.5), 10])).toBeCloseTo(8, 5);
  });
  it("returns null where there is no data", async () => {
    const hs = new Heights(async () => null, 1, 8);
    expect(await hs.at([35, 32])).toBeNull();
  });
});

describe("sampling and climb", () => {
  it("samples every step and ends at the end", () => {
    const line: LonLat[] = [[35, 32], [35, 32.01]];
    const s = sampleLine(line, 100);
    const total = lineLengthM(line);
    expect(s[0].d).toBe(0);
    expect(s[1].d).toBe(100);
    expect(s[s.length - 1].d).toBeCloseTo(total, 3);
  });
  it("counts climb and descent, ignoring small noise", () => {
    expect(climb([100, 150, 148, 250, 200, 201, 199])).toEqual({ up: 150, down: 50 });
  });
  it("the walking time adds 10 minutes per 100 m of climb (8.6)", () => {
    // 6 km at 4 km/h = 90 min; +300 m climb = +30 min -> 120 min
    expect(estimateMinutes(6000, 300, 4)).toBe(120);
  });
});

describe("profile of a route", () => {
  it("climb along a steady slope, and climb still ahead", async () => {
    // Height grows 1 m per pixel eastwards; walk east along a parallel.
    const size = 512, z = 12;
    const hs = new Heights(async (_z, x) => {
      const t = new Float32Array(size * size);
      for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) t[r * size + c] = (x * size + c) * 0.05;
      return t;
    }, z, size);
    const route: LonLat[] = [[35.30, 32.60], [35.33, 32.60]];
    const p = (await profileOf(hs, route, 25))!;
    expect(p).not.toBeNull();
    expect(p.down).toBe(0);
    const expectedUp = p.h[p.h.length - 1] - p.h[0];
    expect(p.up).toBeGreaterThan(expectedUp - 4);
    expect(p.up).toBeLessThanOrEqual(Math.round(expectedUp) + 1);
    expect(climbAhead(p, 0)).toBe(p.up);
    expect(climbAhead(p, p.d[p.d.length - 1])).toBeLessThan(4);
  });
});
