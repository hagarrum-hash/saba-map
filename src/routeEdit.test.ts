import { describe, expect, it } from "vitest";
import type { LonLat } from "./geo";
import { editWaypoints, insertVia } from "./routeEdit";

// A straight line east, one coordinate every 0.001° (about 94 m).
const line = (from: number, to: number, lat = 32.7): LonLat[] => {
  const out: LonLat[] = [];
  for (let i = from; i <= to; i++) out.push([35 + i * 0.001, lat]);
  return out;
};

describe("dragging the route line", () => {
  it("A to B: the dropped point goes between them", () => {
    const coords = line(0, 20);
    const drop: LonLat = [35.010, 32.705];
    expect(insertVia(coords, [coords[0], coords[20]], coords[9], drop)).toEqual([coords[0], drop, coords[20]]);
  });

  it("A, B, C: a grab in the B to C leg goes after B", () => {
    const coords = line(0, 20);
    const [a, b, c] = [coords[0], coords[8], coords[20]];
    const drop: LonLat = [35.015, 32.704];
    expect(insertVia(coords, [a, b, c], coords[14], drop)).toEqual([a, b, drop, c]);
    expect(insertVia(coords, [a, b, c], coords[3], drop)).toEqual([a, drop, b, c]);
  });

  it("a loop: a grab near the end goes in the last leg, the loop keeps its order", () => {
    // East 10 steps, north 10, back west and south to the start.
    const east = line(0, 10);
    const north: LonLat[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => [35.010, 32.7 + i * 0.001]);
    const back: LonLat[] = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((i) => [35 + i * 0.001, 32.7 + i * 0.001]);
    const coords = [...east, ...north, ...back];
    const [a, b, c] = [coords[0], coords[10], coords[20]];
    const drop: LonLat = [34.998, 32.703];
    expect(insertVia(coords, [a, b, c, a], coords[28], drop)).toEqual([a, b, c, drop, a]);
  });

  it("out and back: only the way out is edited", () => {
    const out = line(0, 12);
    const coords = [...out, ...[...out].reverse().slice(1)];
    const e = editWaypoints(coords, undefined, true);
    expect(e.out).toEqual(out);
    expect(e.wps).toEqual([out[0], out[12]]);
    expect(editWaypoints(out, undefined, false).wps).toEqual([out[0], out[12]]);
    const wps: LonLat[] = [out[0], out[5], out[12]];
    expect(editWaypoints(out, wps, false).wps).toBe(wps);
  });
});
