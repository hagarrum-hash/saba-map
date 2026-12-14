// Navigation logic (CLAUDE.md 8.7), kept free of the DOM so it can be tested
// with a simulated walk. Progress comes from projecting the position on the
// route line, never from a straight line.
import { airDistanceM, bearingDeg, type LonLat } from "./geo";

export interface NavFix {
  lon: number;
  lat: number;
  accuracy: number;
  /** ms */
  time: number;
}

export interface NavState {
  walkedM: number;
  remainingM: number;
  /** Set while Grandpa is off the route. */
  offRoute: { distanceM: number; toPoint: LonLat; bearing: number } | null;
  arrived: boolean;
  /** True on the update where an alert should fire (vibrate once). */
  alertNow: boolean;
}

export interface NavOptions {
  offRouteMeters: number;
  offRouteSeconds: number;
  /** Off-route is judged only when GPS accuracy is better than this. */
  maxAccuracyM: number;
  arriveMeters: number;
}

export const NAV_DEFAULTS: NavOptions = {
  offRouteMeters: 40,
  offRouteSeconds: 20,
  maxAccuracyM: 30,
  arriveMeters: 30,
};

interface Proj { along: number; off: number; point: LonLat }

/** How far back and ahead of the last position to look for the next one. */
const BACK_M = 50;
const AHEAD_M = 500;

export class NavTracker {
  readonly totalM: number;
  private cum: number[];
  private farSince: number | null = null;
  private offAlerted = false;
  private maxAlong = 0;
  private lastAlong: number | null = null;
  private arrived = false;
  /** Ends where it starts (a loop, out and back): the start is also the end. */
  private readonly closed: boolean;

  constructor(private coords: LonLat[], private opts: NavOptions = NAV_DEFAULTS) {
    this.cum = [0];
    for (let i = 1; i < coords.length; i++) this.cum.push(this.cum[i - 1] + airDistanceM(coords[i - 1], coords[i]));
    this.totalM = this.cum[this.cum.length - 1] ?? 0;
    this.closed = coords.length > 1 && airDistanceM(coords[0], coords[coords.length - 1]) <= 2 * opts.arriveMeters;
  }

  /** Nearest point on the route among segments that overlap [from, to] metres
   *  along it. Routes that come back the same way (out and back, loops) have
   *  two equally near places; the window picks the one Grandpa is on. */
  private project(p: LonLat, from: number, to: number, target?: number): Proj | null {
    const kx = Math.cos((p[1] * Math.PI) / 180);
    let best: Proj | null = null;
    for (let i = 0; i < this.coords.length - 1; i++) {
      if (this.cum[i + 1] < from || this.cum[i] > to) continue;
      const a = this.coords[i], b = this.coords[i + 1];
      const dx = (b[0] - a[0]) * kx, dy = b[1] - a[1];
      const l2 = dx * dx + dy * dy;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, (((p[0] - a[0]) * kx) * dx + (p[1] - a[1]) * dy) / l2));
      const q: LonLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const along = this.cum[i] + (this.cum[i + 1] - this.cum[i]) * t;
      const off = airDistanceM(p, q);
      // Ties (within 1 m, where the route doubles back on itself) go to the
      // point nearest the expected position, or to the earlier one.
      const better = !best || off < best.off - 1 ||
        (Math.abs(off - best.off) <= 1 && target !== undefined && Math.abs(along - target) < Math.abs(best.along - target));
      if (better) best = { along, off, point: q };
    }
    return best;
  }

  update(f: NavFix): NavState {
    const p: LonLat = [f.lon, f.lat];
    // On a route that ends where it starts, the first fix is near both ends;
    // GPS jitter toward the way back must not count as the end (arrived, and
    // no off-route alerts after it). Navigation starts at the start: look in
    // the first half. Later fixes may still jump to a much nearer part.
    const global = this.lastAlong === null && this.closed
      ? this.project(p, 0, this.totalM / 2, 0)!
      : this.project(p, -Infinity, Infinity)!;
    let proj = global;
    if (this.lastAlong !== null) {
      // Expect a little progress since the last fix.
      const local = this.project(p, this.lastAlong - BACK_M, this.lastAlong + AHEAD_M, this.lastAlong + 15);
      // Stay with the nearby part of the route unless another part is much
      // closer (a shortcut, or navigation started in the middle).
      if (local && !(global.off < local.off - 30 && global.off < this.opts.offRouteMeters)) proj = local;
    }
    this.lastAlong = proj.along;
    const walked = proj.along;
    if (walked > this.maxAlong) this.maxAlong = walked;
    const remaining = Math.max(0, this.totalM - walked);

    let alertNow = false;
    let offRoute: NavState["offRoute"] = null;
    const reliable = f.accuracy < this.opts.maxAccuracyM;
    if (reliable && proj.off > this.opts.offRouteMeters) {
      this.farSince ??= f.time;
      if (f.time - this.farSince >= this.opts.offRouteSeconds * 1000) {
        offRoute = { distanceM: proj.off, toPoint: proj.point, bearing: bearingDeg(p, proj.point) };
        if (!this.offAlerted) {
          this.offAlerted = true;
          alertNow = true;
        }
      }
    } else if (reliable || proj.off <= this.opts.offRouteMeters) {
      this.farSince = null;
      this.offAlerted = false;
    }

    const end = this.coords[this.coords.length - 1];
    if (!this.arrived && this.maxAlong > this.totalM * 0.5 &&
        (remaining <= this.opts.arriveMeters || airDistanceM(p, end) <= this.opts.arriveMeters)) {
      this.arrived = true;
      alertNow = true;
    }
    return { walkedM: walked, remainingM: remaining, offRoute, arrived: this.arrived, alertNow };
  }
}

/** Points every `stepM` metres along a line: the simulated walk (?debug=1). */
export function walkPoints(coords: LonLat[], stepM: number): LonLat[] {
  const out: LonLat[] = [coords[0]];
  let carry = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i], b = coords[i + 1];
    const seg = airDistanceM(a, b);
    let d = stepM - carry;
    while (d <= seg) {
      const t = d / seg;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      d += stepM;
    }
    carry = seg - (d - stepM);
  }
  out.push(coords[coords.length - 1]);
  return out;
}
