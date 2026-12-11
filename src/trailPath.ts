// "לאורך השביל" (CLAUDE.md 8.5): shortest way between two points along the
// pieces of one trail. Pieces come from vector tiles, so a trail arrives cut
// at tile edges; pieces are joined where they share a vertex.
import { airDistanceM, type LonLat } from "./geo";

export interface TrailPath {
  lengthM: number;
  coords: LonLat[];
}

const key = ([x, y]: LonLat) => `${x.toFixed(5)},${y.toFixed(5)}`;

interface Snap {
  point: LonLat;
  dist: number;
  a: string;
  b: string;
  /** Distance from the snapped point to a and to b. */
  da: number;
  db: number;
}

/** Nearest point on segment a-b, in a local flat approximation (fine for
 *  segments of a few hundred metres). */
function projectOnSegment(p: LonLat, a: LonLat, b: LonLat): LonLat {
  const kx = Math.cos((p[1] * Math.PI) / 180);
  const ax = a[0] * kx, ay = a[1], bx = b[0] * kx, by = b[1], px = p[0] * kx, py = p[1];
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return [(ax + t * dx) / kx, ay + t * dy];
}

export function pathAlongLines(lines: LonLat[][], from: LonLat, to: LonLat, snapM = 30): TrailPath | null {
  const coord = new Map<string, LonLat>();
  const adj = new Map<string, Map<string, number>>();
  const link = (u: string, v: string, w: number) => {
    if (u === v) return;
    if (!adj.has(u)) adj.set(u, new Map());
    if (!adj.has(v)) adj.set(v, new Map());
    const cur = adj.get(u)!.get(v);
    if (cur === undefined || w < cur) {
      adj.get(u)!.set(v, w);
      adj.get(v)!.set(u, w);
    }
  };
  let best: { from: Snap | null; to: Snap | null } = { from: null, to: null };
  for (const line of lines) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], b = line[i + 1];
      const ka = key(a), kb = key(b);
      coord.set(ka, a);
      coord.set(kb, b);
      link(ka, kb, airDistanceM(a, b));
      for (const which of ["from", "to"] as const) {
        const p = which === "from" ? from : to;
        const q = projectOnSegment(p, a, b);
        const d = airDistanceM(p, q);
        if (!best[which] || d < best[which]!.dist) {
          best[which] = { point: q, dist: d, a: ka, b: kb, da: airDistanceM(q, a), db: airDistanceM(q, b) };
        }
      }
    }
  }
  const s = best.from, t = best.to;
  if (!s || !t || s.dist > snapM || t.dist > snapM) return null;

  const S = "__from", T = "__to";
  coord.set(S, s.point);
  coord.set(T, t.point);
  link(S, s.a, s.da);
  link(S, s.b, s.db);
  link(T, t.a, t.da);
  link(T, t.b, t.db);
  const sameSegment = (s.a === t.a && s.b === t.b) || (s.a === t.b && s.b === t.a);
  if (sameSegment) link(S, T, airDistanceM(s.point, t.point));

  // Dijkstra with a binary heap.
  const dist = new Map<string, number>([[S, 0]]);
  const prev = new Map<string, string>();
  const heap: [number, string][] = [[0, S]];
  const push = (item: [number, string]) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): [number, string] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [d, u] = pop();
    if (u === T) break;
    if (d > (dist.get(u) ?? Infinity)) continue;
    for (const [v, w] of adj.get(u) ?? []) {
      const nd = d + w;
      if (nd < (dist.get(v) ?? Infinity)) {
        dist.set(v, nd);
        prev.set(v, u);
        push([nd, v]);
      }
    }
  }
  const total = dist.get(T);
  if (total === undefined) return null;
  const path: LonLat[] = [];
  for (let k: string | undefined = T; k; k = prev.get(k)) path.push(coord.get(k)!);
  path.reverse();
  return { lengthM: total, coords: path };
}
