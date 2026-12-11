// Navigation logic (CLAUDE.md 8.7), kept free of the DOM so it can be tested
// with a simulated walk. Progress comes from projecting the position on the
// route line, never from a straight line.
import { airDistanceM, bearingDeg, lineLengthM, projectOnLine, type LonLat } from "./geo";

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

export class NavTracker {
  readonly totalM: number;
  private farSince: number | null = null;
  private offAlerted = false;
  private maxAlong = 0;
  private arrived = false;

  constructor(private coords: LonLat[], private opts: NavOptions = NAV_DEFAULTS) {
    this.totalM = lineLengthM(coords);
  }

  update(f: NavFix): NavState {
    const p: LonLat = [f.lon, f.lat];
    const proj = projectOnLine(this.coords, p);
    // For a loop the start and the end are the same place: only count progress
    // that grows steadily, so standing at the start is not "arrived".
    const jumped = proj.alongM - this.maxAlong > 300 && this.maxAlong < this.totalM * 0.5;
    const walked = jumped ? this.maxAlong : proj.alongM;
    if (walked > this.maxAlong) this.maxAlong = walked;
    const remaining = Math.max(0, this.totalM - walked);

    let alertNow = false;
    let offRoute: NavState["offRoute"] = null;
    const reliable = f.accuracy < this.opts.maxAccuracyM;
    if (reliable && proj.offLineM > this.opts.offRouteMeters) {
      this.farSince ??= f.time;
      if (f.time - this.farSince >= this.opts.offRouteSeconds * 1000) {
        offRoute = { distanceM: proj.offLineM, toPoint: proj.point, bearing: bearingDeg(p, proj.point) };
        if (!this.offAlerted) {
          this.offAlerted = true;
          alertNow = true;
        }
      }
    } else if (reliable || proj.offLineM <= this.opts.offRouteMeters) {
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
