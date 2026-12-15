// The walking network built by pipeline/graph.py, and route planning on it
// (next version, DECISIONS.md). Runs in a worker on the phone, offline.
//
// Lengths are real metres along the ways (from the full OSM geometry). The
// planner minimises length x COST_FACTORS[class], so marked trails win over
// unmarked paths, and both win over roads.
import type { LonLat } from "../geo";

export const MARKED = 0, PATH = 1, MINOR = 2, ROAD = 3, BIG_ROAD = 4;
/** Keep in sync with pipeline/graph.py (classes) - factors are app-side only.
 *  Main roads (BIG_ROAD) are there to cross, not to walk along. */
export const COST_FACTORS = [1.0, 1.25, 1.5, 2.2, 6.0];
const MIN_FACTOR = 1.0;

export interface Graph {
  nodes: number;
  edges: number;
  lon: Int32Array; // 1e-6 degrees
  lat: Int32Array;
  a: Uint32Array;
  b: Uint32Array;
  len: Float32Array; // metres
  gStart: Uint32Array;
  gCount: Uint32Array;
  cls: Uint8Array;
  geom: Int32Array; // interior points, lon/lat pairs
  adjStart: Uint32Array;
  adjEdge: Uint32Array;
  grid: Grid;
  /** Connected piece of the network each node belongs to, and piece sizes. */
  comp: Uint32Array;
  compSize: Uint32Array;
}

interface Grid {
  x0: number; y0: number; cell: number; w: number; h: number;
  start: Uint32Array; items: Uint32Array;
}

/** Parse the (already gunzipped) binary written by pipeline/graph.py. */
export function parseGraph(buf: ArrayBuffer): Graph {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== "SBGR") throw new Error("not a routing graph");
  if (dv.getUint32(4, true) !== 1) throw new Error("unknown graph version");
  const n = dv.getUint32(8, true), e = dv.getUint32(12, true), g = dv.getUint32(16, true);
  let off = 20;
  const take = <T>(ctor: new (b: ArrayBuffer, o: number, l: number) => T, count: number, bytes: number): T => {
    const arr = new ctor(buf, off, count);
    off += count * bytes;
    return arr;
  };
  const lon = take(Int32Array, n, 4);
  const lat = take(Int32Array, n, 4);
  const a = take(Uint32Array, e, 4);
  const b = take(Uint32Array, e, 4);
  const len = take(Float32Array, e, 4);
  const gStart = take(Uint32Array, e, 4);
  const gCount = take(Uint32Array, e, 4);
  const cls = take(Uint8Array, e, 1);
  off = (off + 3) & ~3;
  const geom = take(Int32Array, 2 * g, 4);

  // Adjacency (CSR): edges touching each node.
  const deg = new Uint32Array(n + 1);
  for (let i = 0; i < e; i++) { deg[a[i] + 1]++; deg[b[i] + 1]++; }
  for (let i = 0; i < n; i++) deg[i + 1] += deg[i];
  const adjStart = deg;
  const fill = adjStart.slice(0, n);
  const adjEdge = new Uint32Array(2 * e);
  for (let i = 0; i < e; i++) { adjEdge[fill[a[i]]++] = i; adjEdge[fill[b[i]]++] = i; }

  const graph = { nodes: n, edges: e, lon, lat, a, b, len, gStart, gCount, cls, geom, adjStart, adjEdge } as Graph;
  graph.grid = buildGrid(graph);
  labelComponents(graph);
  return graph;
}

/** Label connected pieces, so a point is not snapped to a lone fragment. */
function labelComponents(gr: Graph): void {
  const comp = new Uint32Array(gr.nodes).fill(0xffffffff);
  const sizes: number[] = [];
  const stack = new Uint32Array(gr.nodes);
  for (let s = 0; s < gr.nodes; s++) {
    if (comp[s] !== 0xffffffff) continue;
    const id = sizes.length;
    let top = 0, count = 0;
    stack[top++] = s;
    comp[s] = id;
    while (top) {
      const v = stack[--top];
      count++;
      for (let k = gr.adjStart[v]; k < gr.adjStart[v + 1]; k++) {
        const e = gr.adjEdge[k];
        const w = gr.a[e] === v ? gr.b[e] : gr.a[e];
        if (comp[w] === 0xffffffff) { comp[w] = id; stack[top++] = w; }
      }
    }
    sizes.push(count);
  }
  gr.comp = comp;
  gr.compSize = Uint32Array.from(sizes);
}

/** Pieces with at least this many junctions count as "the network". */
export const BIG_PIECE = 200;

const CELL = 5000; // 0.005 degrees, about 500 m

function edgeBox(gr: Graph, i: number): [number, number, number, number] {
  let x0 = Math.min(gr.lon[gr.a[i]], gr.lon[gr.b[i]]), x1 = Math.max(gr.lon[gr.a[i]], gr.lon[gr.b[i]]);
  let y0 = Math.min(gr.lat[gr.a[i]], gr.lat[gr.b[i]]), y1 = Math.max(gr.lat[gr.a[i]], gr.lat[gr.b[i]]);
  for (let k = 0; k < gr.gCount[i]; k++) {
    const x = gr.geom[2 * (gr.gStart[i] + k)], y = gr.geom[2 * (gr.gStart[i] + k) + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

function buildGrid(gr: Graph): Grid {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < gr.nodes; i++) {
    const x = gr.lon[i], y = gr.lat[i];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (!Number.isFinite(x0)) { x0 = y0 = 0; x1 = y1 = 1; }
  const w = Math.floor((x1 - x0) / CELL) + 1, h = Math.floor((y1 - y0) / CELL) + 1;
  const start = new Uint32Array(w * h + 1);
  const boxes = new Int32Array(4 * gr.edges);
  for (let i = 0; i < gr.edges; i++) {
    const [bx0, by0, bx1, by1] = edgeBox(gr, i);
    const cx0 = Math.floor((bx0 - x0) / CELL), cx1 = Math.floor((bx1 - x0) / CELL);
    const cy0 = Math.floor((by0 - y0) / CELL), cy1 = Math.floor((by1 - y0) / CELL);
    boxes.set([cx0, cy0, cx1, cy1], 4 * i);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) start[cy * w + cx + 1]++;
  }
  for (let c = 0; c < w * h; c++) start[c + 1] += start[c];
  const items = new Uint32Array(start[w * h]);
  const fill = start.slice(0, w * h);
  for (let i = 0; i < gr.edges; i++) {
    for (let cy = boxes[4 * i + 1]; cy <= boxes[4 * i + 3]; cy++) {
      for (let cx = boxes[4 * i]; cx <= boxes[4 * i + 2]; cx++) items[fill[cy * w + cx]++] = i;
    }
  }
  return { x0, y0, cell: CELL, w, h, start, items };
}

/** Points of an edge from a to b, in 1e-6 degrees. */
function edgePoints(gr: Graph, i: number): [number, number][] {
  const pts: [number, number][] = [[gr.lon[gr.a[i]], gr.lat[gr.a[i]]]];
  for (let k = 0; k < gr.gCount[i]; k++) pts.push([gr.geom[2 * (gr.gStart[i] + k)], gr.geom[2 * (gr.gStart[i] + k) + 1]]);
  pts.push([gr.lon[gr.b[i]], gr.lat[gr.b[i]]]);
  return pts;
}

const toLL = ([x, y]: [number, number]): LonLat => [x / 1e6, y / 1e6];

function metres(p: [number, number], q: [number, number]): number {
  const R = 6371008.8, r = Math.PI / 180;
  const lat1 = (p[1] / 1e6) * r, lat2 = (q[1] / 1e6) * r;
  const h = Math.sin((lat2 - lat1) / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin((((q[0] - p[0]) / 1e6) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface Snap {
  edge: number;
  /** Segment index in edgePoints and the snapped point. */
  seg: number;
  point: [number, number];
  /** Metres along the edge from a (scaled to the edge's real length). */
  along: number;
  /** Distance from the asked point to the network, metres. */
  dist: number;
}

/** Nearest point on the network, within maxM metres. `allow` filters by the
 *  connected piece of the edge. Main roads are used only when there is no
 *  path or smaller road in reach: a tap near a road should not send Grandpa
 *  along it. */
export function snap(gr: Graph, p: LonLat, maxM = 600, allow?: (piece: number) => boolean): Snap | null {
  return snapWith(gr, p, maxM, allow, true) ?? snapWith(gr, p, maxM, allow, false);
}

function snapWith(gr: Graph, p: LonLat, maxM: number, allow: ((piece: number) => boolean) | undefined, skipBig: boolean): Snap | null {
  const px = Math.round(p[0] * 1e6), py = Math.round(p[1] * 1e6);
  const kx = Math.cos((p[1] * Math.PI) / 180);
  const { x0, y0, cell, w, h, start, items } = gr.grid;
  const cx = Math.floor((px - x0) / cell), cy = Math.floor((py - y0) / cell);
  const rings = Math.ceil(maxM / 450);
  let best: Snap | null = null;
  const seen = new Set<number>();
  for (let yy = cy - rings; yy <= cy + rings; yy++) {
    if (yy < 0 || yy >= h) continue;
    for (let xx = cx - rings; xx <= cx + rings; xx++) {
      if (xx < 0 || xx >= w) continue;
      const c = yy * w + xx;
      for (let k = start[c]; k < start[c + 1]; k++) {
        const ei = items[k];
        if (seen.has(ei)) continue;
        seen.add(ei);
        if (allow && !allow(gr.comp[gr.a[ei]])) continue;
        if (skipBig && gr.cls[ei] === BIG_ROAD) continue;
        const pts = edgePoints(gr, ei);
        for (let s = 0; s < pts.length - 1; s++) {
          const [ax, ay] = pts[s], [bx, by] = pts[s + 1];
          const dx = (bx - ax) * kx, dy = by - ay;
          const l2 = dx * dx + dy * dy;
          const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, (((px - ax) * kx) * dx + (py - ay) * dy) / l2));
          const q: [number, number] = [Math.round(ax + (bx - ax) * t), Math.round(ay + (by - ay) * t)];
          const d = metres([px, py], q);
          if (d <= maxM && (!best || d < best.dist)) best = { edge: ei, seg: s, point: q, along: 0, dist: d };
        }
      }
    }
  }
  if (best) {
    const pts = edgePoints(gr, best.edge);
    let drawn = 0, upTo = 0;
    for (let s = 0; s < pts.length - 1; s++) {
      const l = metres(pts[s], pts[s + 1]);
      if (s < best.seg) upTo += l;
      if (s === best.seg) upTo += metres(pts[s], best.point);
      drawn += l;
    }
    best.along = drawn > 0 ? (upTo / drawn) * gr.len[best.edge] : 0;
  }
  return best;
}

export interface Leg {
  coords: LonLat[];
  lengthM: number;
  /** Metres per class: [marked, path, minor road, road, main road]. */
  byClass: number[];
}

class Heap {
  keys = new Float64Array(1024);
  vals = new Int32Array(1024);
  size = 0;
  push(k: number, v: number) {
    if (this.size === this.keys.length) {
      const nk = new Float64Array(this.size * 2); nk.set(this.keys); this.keys = nk;
      const nv = new Int32Array(this.size * 2); nv.set(this.vals); this.vals = nv;
    }
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= k) break;
      this.keys[i] = this.keys[p]; this.vals[i] = this.vals[p]; i = p;
    }
    this.keys[i] = k; this.vals[i] = v;
  }
  pop(): number {
    const top = this.vals[0];
    const k = this.keys[--this.size], v = this.vals[this.size];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= this.size) break;
      if (c + 1 < this.size && this.keys[c + 1] < this.keys[c]) c++;
      if (this.keys[c] >= k) break;
      this.keys[i] = this.keys[c]; this.vals[i] = this.vals[c]; i = c;
    }
    this.keys[i] = k; this.vals[i] = v;
    return top;
  }
  get minKey() { return this.keys[0]; }
}

/** Search state reused between queries (stamps avoid clearing big arrays). */
export class Planner {
  private g: Float64Array;
  private prevEdge: Int32Array;
  private stamp: Uint32Array;
  private run = 0;

  readonly gr: Graph;

  constructor(gr: Graph) {
    this.gr = gr;
    this.g = new Float64Array(gr.nodes);
    this.prevEdge = new Int32Array(gr.nodes);
    this.stamp = new Uint32Array(gr.nodes);
  }

  private cost(e: number): number {
    return this.gr.len[e] * COST_FACTORS[this.gr.cls[e]];
  }

  /** Best path between two snapped points, or null if not connected. */
  leg(s: Snap, t: Snap, maxSettled = 3_000_000): Leg | null {
    const gr = this.gr;
    this.run++;
    const run = this.run, g = this.g, prev = this.prevEdge, stamp = this.stamp;
    const tx = t.point[0], ty = t.point[1];
    const hNode = (v: number) => metres([gr.lon[v], gr.lat[v]], [tx, ty]) * MIN_FACTOR;
    const heap = new Heap();
    const relax = (v: number, cost: number, viaEdge: number) => {
      if (stamp[v] !== run || cost < g[v]) {
        stamp[v] = run; g[v] = cost; prev[v] = viaEdge;
        heap.push(cost + hNode(v), v);
      }
    };
    const fs = COST_FACTORS[gr.cls[s.edge]], ft = COST_FACTORS[gr.cls[t.edge]];
    relax(gr.a[s.edge], s.along * fs, -1);
    relax(gr.b[s.edge], (gr.len[s.edge] - s.along) * fs, -2);

    let best = Infinity, bestEnd = -1; // -3 = same edge direct
    if (s.edge === t.edge) { best = Math.abs(t.along - s.along) * fs; bestEnd = -3; }
    const ta = gr.a[t.edge], tb = gr.b[t.edge];
    let settled = 0;
    while (heap.size) {
      if (heap.minKey >= best) break;
      const v = heap.pop();
      if (++settled > maxSettled) break;
      const gv = g[v];
      if (v === ta && gv + t.along * ft < best) { best = gv + t.along * ft; bestEnd = ta; }
      if (v === tb && gv + (gr.len[t.edge] - t.along) * ft < best) { best = gv + (gr.len[t.edge] - t.along) * ft; bestEnd = tb; }
      for (let k = gr.adjStart[v]; k < gr.adjStart[v + 1]; k++) {
        const e = gr.adjEdge[k];
        const w = gr.a[e] === v ? gr.b[e] : gr.a[e];
        relax(w, gv + this.cost(e), e);
      }
    }
    if (bestEnd === -1) return null;
    return this.build(s, t, bestEnd);
  }

  private build(s: Snap, t: Snap, end: number): Leg {
    const gr = this.gr;
    const byClass = [0, 0, 0, 0, 0];
    const out: [number, number][] = [];
    const push = (pts: [number, number][]) => {
      for (const p of pts) {
        const last = out[out.length - 1];
        if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
      }
    };
    if (end === -3) {
      // Both points on the same edge.
      const pts = edgePoints(gr, s.edge);
      const forward = t.along >= s.along;
      const mid = forward ? pts.slice(s.seg + 1, t.seg + 1) : pts.slice(t.seg + 1, s.seg + 1).reverse();
      push([s.point, ...mid, t.point]);
      const l = Math.abs(t.along - s.along);
      byClass[gr.cls[s.edge]] += l;
      return { coords: out.map(toLL), lengthM: l, byClass };
    }
    // Walk back from the end node to the start edge.
    const edges: number[] = [];
    let v = end;
    while (this.prevEdge[v] >= 0) {
      const e = this.prevEdge[v];
      edges.push(e);
      v = gr.a[e] === v ? gr.b[e] : gr.a[e];
    }
    edges.reverse();
    const startNode = v; // a or b of the start edge
    const sPts = edgePoints(gr, s.edge);
    if (startNode === gr.a[s.edge]) {
      push([s.point, ...sPts.slice(0, s.seg + 1).reverse()]);
      byClass[gr.cls[s.edge]] += s.along;
    } else {
      push([s.point, ...sPts.slice(s.seg + 1)]);
      byClass[gr.cls[s.edge]] += gr.len[s.edge] - s.along;
    }
    let at = startNode;
    for (const e of edges) {
      const pts = edgePoints(gr, e);
      push(gr.a[e] === at ? pts : pts.reverse());
      byClass[gr.cls[e]] += gr.len[e];
      at = gr.a[e] === at ? gr.b[e] : gr.a[e];
    }
    const tPts = edgePoints(gr, t.edge);
    if (end === gr.a[t.edge]) {
      push([...tPts.slice(0, t.seg + 1), t.point]);
      byClass[gr.cls[t.edge]] += t.along;
    } else {
      push([...tPts.slice(t.seg + 1).reverse(), t.point]);
      byClass[gr.cls[t.edge]] += gr.len[t.edge] - t.along;
    }
    const lengthM = byClass.reduce((x, y) => x + y, 0);
    return { coords: out.map(toLL), lengthM, byClass };
  }
}

export type RouteResult =
  | { ok: true; coords: LonLat[]; lengthM: number; byClass: number[]; snapM: number[];
      /** Where each of the given points is in `coords` (an index). */
      at: number[] }
  | { ok: false; reason: "far" | "no-connection"; index: number };

/** Route through the given points in order (at least two). */
export function planRoute(planner: Planner, points: LonLat[], maxSnapM = 600): RouteResult {
  const gr = planner.gr;
  const snaps: Snap[] = [];
  // The first point goes to the main network if it is in reach; the others to
  // the same piece as the first, so the route can connect them.
  let piece = -1;
  for (let i = 0; i < points.length; i++) {
    let s: Snap | null;
    if (i === 0) {
      s = snap(gr, points[i], maxSnapM, (c) => gr.compSize[c] >= BIG_PIECE) ?? snap(gr, points[i], maxSnapM);
      if (s) piece = gr.comp[gr.a[s.edge]];
    } else {
      s = snap(gr, points[i], maxSnapM, (c) => c === piece);
      if (!s) {
        if (snap(gr, points[i], maxSnapM)) return { ok: false, reason: "no-connection", index: i };
      }
    }
    if (!s) return { ok: false, reason: "far", index: i };
    snaps.push(s);
  }
  const coords: LonLat[] = [];
  const at = [0];
  const byClass = [0, 0, 0, 0, 0];
  let lengthM = 0;
  for (let i = 0; i < snaps.length - 1; i++) {
    const leg = planner.leg(snaps[i], snaps[i + 1]);
    if (!leg) return { ok: false, reason: "no-connection", index: i + 1 };
    for (const c of leg.coords) {
      const last = coords[coords.length - 1];
      if (!last || last[0] !== c[0] || last[1] !== c[1]) coords.push(c);
    }
    leg.byClass.forEach((m, k) => (byClass[k] += m));
    lengthM += leg.lengthM;
    at.push(coords.length - 1);
  }
  return { ok: true, coords, lengthM, byClass, snapM: snaps.map((s) => s.dist), at };
}

/** Write a graph in the pipeline's binary format (used by tests). */
export function encodeGraph(input: {
  nodes: LonLat[];
  edges: { a: number; b: number; cls: number; via?: LonLat[]; len?: number }[];
}): ArrayBuffer {
  const n = input.nodes.length, e = input.edges.length;
  const geomPts: [number, number][] = [];
  const starts: number[] = [], counts: number[] = [], lens: number[] = [];
  for (const ed of input.edges) {
    starts.push(geomPts.length);
    const via = (ed.via ?? []).map(([x, y]) => [Math.round(x * 1e6), Math.round(y * 1e6)] as [number, number]);
    counts.push(via.length);
    geomPts.push(...via);
    const all: [number, number][] = [
      [Math.round(input.nodes[ed.a][0] * 1e6), Math.round(input.nodes[ed.a][1] * 1e6)], ...via,
      [Math.round(input.nodes[ed.b][0] * 1e6), Math.round(input.nodes[ed.b][1] * 1e6)]];
    let l = 0;
    for (let i = 0; i < all.length - 1; i++) l += metres(all[i], all[i + 1]);
    lens.push(ed.len ?? l);
  }
  const clsBytes = (e + 3) & ~3;
  const size = 20 + 8 * n + 20 * e + clsBytes + 8 * geomPts.length;
  const buf = new ArrayBuffer(size);
  const dv = new DataView(buf);
  [..."SBGR"].forEach((c, i) => dv.setUint8(i, c.charCodeAt(0)));
  dv.setUint32(4, 1, true); dv.setUint32(8, n, true); dv.setUint32(12, e, true); dv.setUint32(16, geomPts.length, true);
  let off = 20;
  for (const [x] of input.nodes) { dv.setInt32(off, Math.round(x * 1e6), true); off += 4; }
  for (const [, y] of input.nodes) { dv.setInt32(off, Math.round(y * 1e6), true); off += 4; }
  for (const ed of input.edges) { dv.setUint32(off, ed.a, true); off += 4; }
  for (const ed of input.edges) { dv.setUint32(off, ed.b, true); off += 4; }
  for (const l of lens) { dv.setFloat32(off, l, true); off += 4; }
  for (const s of starts) { dv.setUint32(off, s, true); off += 4; }
  for (const c of counts) { dv.setUint32(off, c, true); off += 4; }
  for (const ed of input.edges) { dv.setUint8(off, ed.cls); off += 1; }
  off = 20 + 8 * n + 20 * e + clsBytes;
  for (const [x, y] of geomPts) { dv.setInt32(off, x, true); dv.setInt32(off + 4, y, true); off += 8; }
  return buf;
}
