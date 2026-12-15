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

  it("a grab in the middle of a long straight part goes in that part's leg", () => {
    // A loop: 375 m east, 65 m north, back west beside the way out, south home.
    const A: LonLat = [35.000, 32.7], B: LonLat = [35.004, 32.7], C: LonLat = [35.000, 32.7006];
    const coords: LonLat[] = [A, B, [35.004, 32.7006], C, A];
    const drop: LonLat = [35.002, 32.703];
    // Grabbed on the way back (B to C), nearer the far vertex C.
    const grab: LonLat = [35.0015, 32.7006];
    expect(insertVia(coords, [A, B, C, A], grab, drop)).toEqual([A, B, drop, C, A]);
    expect(insertVia(coords, [A, B, C, A], grab, drop, [0, 1, 3, 4])).toEqual([A, B, drop, C, A]);
  });

  it("uses where the route planner put each point, when known", () => {
    const coords = line(0, 20);
    // The second point was tapped 500 m off the path; the planner put it at index 12.
    const wps: LonLat[] = [coords[0], [35.008, 32.705], coords[20]];
    const drop: LonLat = [35.010, 32.702];
    expect(insertVia(coords, wps, coords[10], drop, [0, 12, 20])).toEqual([wps[0], drop, wps[1], wps[2]]);
    expect(insertVia(coords, wps, coords[14], drop, [0, 12, 20])).toEqual([wps[0], wps[1], drop, wps[2]]);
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
