import { describe, expect, it } from "vitest";
import { lineLengthM, type LonLat } from "./geo";
import { NavTracker, walkPoints } from "./navTracker";

const route: LonLat[] = [[35.30, 32.60], [35.30, 32.61], [35.31, 32.61], [35.31, 32.62]];

function walk(points: LonLat[], t0 = 0, dtMs = 5000, accuracy = 8) {
  return points.map((p, i) => ({ lon: p[0], lat: p[1], accuracy, time: t0 + i * dtMs }));
}

describe("NavTracker: simulated walk", () => {
  it("progress grows along the route and the end is detected", () => {
    const nav = new NavTracker(route);
    const total = lineLengthM(route);
    expect(nav.totalM).toBeCloseTo(total, 3);
    const pts = walkPoints(route, 25);
    let last = -1;
    let arrivedAt = -1;
    pts.forEach((f, i) => {
      const s = nav.update(walk([f])[0]);
      expect(s.walkedM).toBeGreaterThanOrEqual(last - 1);
      expect(s.walkedM + s.remainingM).toBeCloseTo(total, -1);
      expect(s.offRoute).toBeNull();
      last = s.walkedM;
      if (s.arrived && arrivedAt < 0) arrivedAt = i;
    });
    expect(arrivedAt).toBeGreaterThan(pts.length * 0.8);
  });

  it("halfway, walked and remaining are about half each", () => {
    const nav = new NavTracker(route);
    const pts = walkPoints(route, 25);
    let s = nav.update(walk([pts[0]])[0]);
    const half = Math.floor(pts.length / 2);
    for (let i = 1; i <= half; i++) s = nav.update(walk([pts[i]], i * 5000)[0]);
    expect(s.walkedM / nav.totalM).toBeGreaterThan(0.4);
    expect(s.walkedM / nav.totalM).toBeLessThan(0.6);
  });

  it("off route only after 40 m for 20 s, and only with good accuracy", () => {
    const nav = new NavTracker(route);
    const off: LonLat = [35.3008, 32.605]; // ~75 m east of the first leg
    // poor accuracy: never off route
    for (let t = 0; t <= 60_000; t += 5000) {
      expect(nav.update({ lon: off[0], lat: off[1], accuracy: 45, time: t }).offRoute).toBeNull();
    }
    const nav2 = new NavTracker(route);
    let alerts = 0;
    let firstOff = -1;
    for (let t = 0; t <= 60_000; t += 5000) {
      const s = nav2.update({ lon: off[0], lat: off[1], accuracy: 10, time: t });
      if (s.alertNow) alerts++;
      if (s.offRoute && firstOff < 0) firstOff = t;
    }
    expect(firstOff).toBe(20_000);
    expect(alerts).toBe(1);
    // back on the route clears it
    const back = nav2.update({ lon: 35.30, lat: 32.605, accuracy: 10, time: 65_000 });
    expect(back.offRoute).toBeNull();
  });

  it("standing at the start of a loop is not arriving", () => {
    const loop: LonLat[] = [[35.30, 32.60], [35.30, 32.61], [35.31, 32.61], [35.30, 32.60]];
    const nav = new NavTracker(loop);
    const s = nav.update({ lon: 35.30, lat: 32.60, accuracy: 5, time: 0 });
    expect(s.arrived).toBe(false);
    expect(s.walkedM).toBeLessThan(50);
  });
});
