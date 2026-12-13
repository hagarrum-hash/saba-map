// Heights from the Mapterhorn elevation tiles (CLAUDE.md 6.4): profile of a
// route, total climb, and the walking time that includes it (8.6).
import { airDistanceM, type LonLat } from "./geo";

/** Terrarium: height = R*256 + G + B/256 - 32768 (metres). */
export function decodeTerrarium(rgba: Uint8ClampedArray | Uint8Array, size: number): Float32Array {
  const out = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    out[i] = rgba[4 * i] * 256 + rgba[4 * i + 1] + rgba[4 * i + 2] / 256 - 32768;
  }
  return out;
}

export type TileLoader = (z: number, x: number, y: number) => Promise<Float32Array | null>;

export const DEM_ZOOM = 12;
export const DEM_SIZE = 512;

/** Height at points, bilinear between pixel centres, across tile edges. */
export class Heights {
  private tiles = new Map<string, Promise<Float32Array | null>>();
  constructor(private load: TileLoader, private z = DEM_ZOOM, private size = DEM_SIZE) {}

  private tile(x: number, y: number): Promise<Float32Array | null> {
    const k = `${x}/${y}`;
    let t = this.tiles.get(k);
    if (!t) {
      t = this.load(this.z, x, y).catch(() => null);
      this.tiles.set(k, t);
      if (this.tiles.size > 64) this.tiles.delete(this.tiles.keys().next().value!);
    }
    return t;
  }

  private async pixel(gx: number, gy: number): Promise<number | null> {
    const s = this.size;
    const t = await this.tile(Math.floor(gx / s), Math.floor(gy / s));
    if (!t) return null;
    return t[(gy - Math.floor(gy / s) * s) * s + (gx - Math.floor(gx / s) * s)];
  }

  async at(p: LonLat): Promise<number | null> {
    const n = this.size * 2 ** this.z;
    const lat = (p[1] * Math.PI) / 180;
    // global pixel coordinates; pixel centres are at integer + 0.5
    const fx = ((p[0] + 180) / 360) * n - 0.5;
    const fy = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n - 0.5;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const [a, b, c, d] = await Promise.all([
      this.pixel(x0, y0), this.pixel(x0 + 1, y0), this.pixel(x0, y0 + 1), this.pixel(x0 + 1, y0 + 1)]);
    if (a === null || b === null || c === null || d === null) return null;
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  }
}

/** Points every `stepM` metres along a line, with their distance from the start. */
export function sampleLine(coords: LonLat[], stepM: number): { p: LonLat; d: number }[] {
  const out: { p: LonLat; d: number }[] = [{ p: coords[0], d: 0 }];
  let done = 0, next = stepM;
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i], b = coords[i + 1];
    const seg = airDistanceM(a, b);
    while (seg > 0 && next <= done + seg) {
      const t = (next - done) / seg;
      out.push({ p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], d: next });
      next += stepM;
    }
    done += seg;
  }
  if (done > out[out.length - 1].d) out.push({ p: coords[coords.length - 1], d: done });
  return out;
}

/** Total climb and descent, ignoring ups and downs smaller than `noiseM`. */
export function climb(heights: number[], noiseM = 3): { up: number; down: number } {
  let up = 0, down = 0;
  if (!heights.length) return { up, down };
  let ref = heights[0];
  for (const h of heights) {
    if (h - ref >= noiseM) { up += h - ref; ref = h; }
    else if (ref - h >= noiseM) { down += ref - h; ref = h; }
  }
  return { up: Math.round(up), down: Math.round(down) };
}

export interface Profile {
  /** metres from the start */
  d: number[];
  /** metres above sea level */
  h: number[];
  up: number;
  down: number;
  min: number;
  max: number;
  /** climb done by each sample, for "remaining climb" in navigation */
  upTo: number[];
}

/** Height profile of a route; null when there is no elevation data there. */
export async function profileOf(heights: Heights, coords: LonLat[], stepM = 25): Promise<Profile | null> {
  if (coords.length < 2) return null;
  const pts = sampleLine(coords, stepM);
  const hs = await Promise.all(pts.map((s) => heights.at(s.p)));
  if (hs.some((h) => h === null)) return null;
  const h = hs as number[];
  // 3-point smoothing: the grid is about 16 m, so single-sample bumps are noise.
  const smooth = h.map((v, i) => (h[Math.max(0, i - 1)] + v + h[Math.min(h.length - 1, i + 1)]) / 3);
  const { up, down } = climb(smooth);
  const upTo: number[] = [];
  let ref = smooth[0], acc = 0;
  for (const v of smooth) {
    if (v - ref >= 3) { acc += v - ref; ref = v; } else if (ref - v >= 3) ref = v;
    upTo.push(acc);
  }
  return {
    d: pts.map((s) => s.d), h: smooth, up, down,
    min: Math.round(Math.min(...smooth)), max: Math.round(Math.max(...smooth)), upTo,
  };
}

/** Climb still ahead after walking `walkedM` metres. */
export function climbAhead(p: Profile, walkedM: number): number {
  let i = 0;
  while (i < p.d.length - 1 && p.d[i + 1] <= walkedM) i++;
  return Math.max(0, p.up - p.upTo[i]);
}
