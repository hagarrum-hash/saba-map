import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { airDistanceM, lineLengthM, type LonLat } from "../geo";
import { BIG_ROAD, encodeGraph, MARKED, MINOR, parseGraph, PATH, planRoute, Planner, snap } from "./graph";

// A small network near Mount Tabor (coordinates are only for scale):
//
//   0 ---------- 1 ---------- 2        top row: unmarked path (PATH)
//   |                         |
//   3 ---------- 4 ---------- 5        bottom row: marked trail, a bit longer (via a bend)
//
//   6 ---- 7                           separate piece, not connected
const N: LonLat[] = [
  [35.380, 32.690], [35.390, 32.690], [35.400, 32.690],
  [35.380, 32.685], [35.390, 32.685], [35.400, 32.685],
  [35.450, 32.700], [35.455, 32.700],
];
function net() {
  return parseGraph(encodeGraph({
    nodes: N,
    edges: [
      { a: 0, b: 1, cls: PATH },
      { a: 1, b: 2, cls: PATH },
      { a: 0, b: 3, cls: MINOR },
      { a: 2, b: 5, cls: MINOR },
      { a: 3, b: 4, cls: MARKED, via: [[35.385, 32.6838]] },
      { a: 4, b: 5, cls: MARKED },
      { a: 6, b: 7, cls: PATH },
    ],
  }));
}

describe("routing graph", () => {
  it("reads the binary format and builds adjacency", () => {
    const g = net();
    expect(g.nodes).toBe(8);
    expect(g.edges).toBe(7);
    expect(g.adjStart[1] - g.adjStart[0]).toBe(2); // node 0: edges 0-1 and 0-3
    expect(g.len[0]).toBeCloseTo(airDistanceM(N[0], N[1]), 0);
  });

  it("snaps a point to the nearest way", () => {
    const g = net();
    const s = snap(g, [35.395, 32.6852])!;
    expect(s.edge).toBe(5);
    expect(s.dist).toBeLessThan(30);
    expect(s.along).toBeCloseTo(airDistanceM(N[4], N[5]) / 2, -1);
    expect(snap(g, [35.20, 32.50])).toBeNull();
  });

  it("follows the ways, and the length is the sum of the parts", () => {
    const g = net();
    const r = planRoute(new Planner(g), [[35.381, 32.6902], [35.399, 32.6902]]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lengthM).toBeCloseTo(airDistanceM([35.381, 32.69], [35.399, 32.69]), -1);
    expect(lineLengthM(r.coords)).toBeCloseTo(r.lengthM, -1);
    expect(r.byClass[PATH]).toBeCloseTo(r.lengthM, 0);
  });

  it("prefers a marked trail over a slightly shorter unmarked path", () => {
    const g = net();
    // From the middle of the left side to the middle of the right side.
    const r = planRoute(new Planner(g), [[35.3799, 32.6875], [35.4001, 32.6875]]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.byClass[MARKED]).toBeGreaterThan(r.byClass[PATH]);
  });

  it("goes through via points in order", () => {
    const g = net();
    const r = planRoute(new Planner(g), [[35.381, 32.69], [35.395, 32.685], [35.399, 32.69]]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.coords.some(([x, y]) => Math.abs(x - 35.395) < 1e-4 && Math.abs(y - 32.685) < 1e-4)).toBe(true);
  });

  it("says where each point is along the route", () => {
    const g = net();
    const pts: [number, number][] = [[35.381, 32.69], [35.395, 32.685], [35.399, 32.69]];
    const r = planRoute(new Planner(g), pts);
    if (!r.ok) throw new Error("no route");
    expect(r.at).toHaveLength(3);
    expect(r.at[0]).toBe(0);
    expect(r.at[2]).toBe(r.coords.length - 1);
    expect(r.at[1]).toBeGreaterThan(0);
    expect(r.at[1]).toBeLessThan(r.coords.length - 1);
    const [lon, lat] = r.coords[r.at[1]];
    expect(Math.hypot((lon - 35.395) * 94_000, (lat - 32.685) * 111_000)).toBeLessThan(400);
  });

  it("works when both points are on the same way, in either direction", () => {
    const g = net();
    const p = new Planner(g);
    const fwd = planRoute(p, [[35.382, 32.69], [35.388, 32.69]]);
    const back = planRoute(p, [[35.388, 32.69], [35.382, 32.69]]);
    expect(fwd.ok && back.ok).toBe(true);
    if (!fwd.ok || !back.ok) return;
    expect(fwd.lengthM).toBeCloseTo(airDistanceM([35.382, 32.69], [35.388, 32.69]), -1);
    expect(back.lengthM).toBeCloseTo(fwd.lengthM, 1);
  });

  it("says when there is no connection, or no way nearby", () => {
    const g = net();
    const p = new Planner(g);
    const r = planRoute(p, [[35.381, 32.69], [35.452, 32.70]]);
    expect(r).toEqual({ ok: false, reason: "no-connection", index: 1 });
    expect(planRoute(p, [[35.381, 32.69], [35.6, 32.9]])).toEqual({ ok: false, reason: "far", index: 1 });
  });
});

describe("main roads", () => {
  it("a point is not snapped to a main road when a path is in reach", () => {
    const nodes: LonLat[] = [[35.30, 32.600], [35.31, 32.600], [35.30, 32.602], [35.31, 32.602]];
    const g = parseGraph(encodeGraph({ nodes, edges: [
      { a: 0, b: 1, cls: BIG_ROAD }, // the road, 22 m from the point
      { a: 2, b: 3, cls: PATH },     // a path, 200 m away
    ] }));
    const s = snap(g, [35.305, 32.6002])!;
    expect(g.cls[s.edge]).toBe(PATH);
  });
  it("but a main road is used when nothing else is near", () => {
    const nodes: LonLat[] = [[35.30, 32.600], [35.31, 32.600]];
    const g = parseGraph(encodeGraph({ nodes, edges: [{ a: 0, b: 1, cls: BIG_ROAD }] }));
    expect(snap(g, [35.305, 32.6002])).not.toBeNull();
  });
});

describe("lone fragments", () => {
  it("snaps to the connected network, not to a nearer lone piece", () => {
    // A long trail of 250 junctions going east, and a tiny fragment right next
    // to the start point but not connected to anything.
    const nodes: LonLat[] = [];
    const edges: { a: number; b: number; cls: number }[] = [];
    for (let i = 0; i < 250; i++) {
      nodes.push([35.30 + i * 0.0005, 32.60]);
      if (i) edges.push({ a: i - 1, b: i, cls: MARKED });
    }
    nodes.push([35.3001, 32.6003], [35.3003, 32.6003]); // fragment, 33 m north
    edges.push({ a: 250, b: 251, cls: PATH });
    const g = parseGraph(encodeGraph({ nodes, edges }));
    const r = planRoute(new Planner(g), [[35.3002, 32.6002], [35.35, 32.60]]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.snapM[0]).toBeGreaterThan(20); // went to the trail, not the fragment
    expect(r.lengthM).toBeCloseTo(airDistanceM([35.3002, 32.60], [35.35, 32.60]), -1);
  });
});

// The real network built by pipeline/graph.py (set ROUTING_BIN to run).
const REAL = process.env.ROUTING_BIN ?? "";
describe.skipIf(!REAL || !existsSync(REAL))("real network", () => {
  it("plans a route on Mount Tabor along the ways", () => {
    const raw = gunzipSync(readFileSync(REAL));
    const g = parseGraph(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
    const p = new Planner(g);
    const t0 = performance.now();
    const r = planRoute(p, [[35.3800, 32.6900], [35.3920, 32.6870]]);
    const ms = performance.now() - t0;
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const air = airDistanceM([35.38, 32.69], [35.392, 32.687]);
    expect(r.lengthM).toBeGreaterThan(air);
    expect(r.lengthM).toBeLessThan(air * 4);
    console.log(`Tabor: ${Math.round(r.lengthM)} m along the ways (air ${Math.round(air)} m), ${ms.toFixed(0)} ms, marked ${Math.round(r.byClass[0])} m`);
    // The pair that once snapped to a lone fragment.
    const frag = planRoute(p, [[35.3830, 32.6895], [35.3920, 32.6870]]);
    expect(frag.ok).toBe(true);
    // A long one: Afula to Nazareth.
    const t1 = performance.now();
    const long = planRoute(p, [[35.2890, 32.6075], [35.3035, 32.6996]]);
    console.log(`Afula-Nazareth: ok=${long.ok} ${long.ok ? Math.round(long.lengthM) : ""} m, ${(performance.now() - t1).toFixed(0)} ms`);
    expect(long.ok).toBe(true);
  });
});
