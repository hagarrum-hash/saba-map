import { describe, expect, it } from "vitest";
import type { LonLat } from "./geo";
import { NavTracker, walkPoints } from "./navTracker";

const outbound: LonLat[] = [[35.30, 32.60], [35.30, 32.61], [35.31, 32.61]];
const outAndBack: LonLat[] = [...outbound, ...[...outbound].reverse().slice(1)];
// A "lollipop": out along a stick, around a loop, back along the stick.
const lollipop: LonLat[] = [
  [35.30, 32.60], [35.30, 32.605], // stick
  [35.305, 32.61], [35.30, 32.615], [35.295, 32.61], [35.30, 32.605], // loop
  [35.30, 32.60], // back along the stick
];

// A loop that starts and ends at the same point (about 2.6 km).
const loop: LonLat[] = [[35.30, 32.60], [35.307, 32.60], [35.307, 32.606], [35.30, 32.606], [35.30, 32.60]];

function simulate(route: LonLat[]) {
  const nav = new NavTracker(route);
  const pts = walkPoints(route, 20);
  let last = 0, minDrop = 0, arrivedAt = -1;
  pts.forEach((p, i) => {
    const s = nav.update({ lon: p[0], lat: p[1], accuracy: 8, time: i * 5000 });
    minDrop = Math.min(minDrop, s.walkedM - last);
    last = s.walkedM;
    if (s.arrived && arrivedAt < 0) arrivedAt = i;
  });
  return { nav, pts, last, minDrop, arrivedAt };
}

describe("NavTracker on routes that come back the same way", () => {
  it("out and back: walked keeps growing and the end is reached", () => {
    const r = simulate(outAndBack);
    expect(r.minDrop).toBeGreaterThan(-60);
    expect(r.last).toBeGreaterThan(r.nav.totalM * 0.95);
    expect(r.arrivedAt).toBeGreaterThan(r.pts.length * 0.9);
  });
  it("lollipop: walked keeps growing and the end is reached", () => {
    const r = simulate(lollipop);
    expect(r.minDrop).toBeGreaterThan(-60);
    expect(r.last).toBeGreaterThan(r.nav.totalM * 0.95);
    expect(r.arrivedAt).toBeGreaterThan(r.pts.length * 0.9);
  });
  it("loop: not arrived at the start, arrives at the end", () => {
    const atStart = new NavTracker(loop).update({ lon: 35.30, lat: 32.60, accuracy: 8, time: 0 });
    expect(atStart.arrived).toBe(false);
    const r = simulate(loop);
    expect(r.minDrop).toBeGreaterThan(-60);
    expect(r.last).toBeGreaterThan(r.nav.totalM * 0.95);
    expect(r.arrivedAt).toBeGreaterThan(r.pts.length * 0.9);
  });
  it("loop: a first fix a few metres toward the way back is the start, not the end", () => {
    // 10 m north of the start: nearer the last leg (coming back south) than the first.
    const nav = new NavTracker(loop);
    const first = nav.update({ lon: 35.30, lat: 32.60009, accuracy: 8, time: 0 });
    expect(first.arrived).toBe(false);
    expect(first.walkedM).toBeLessThan(50);
    // A detour later still warns, and the end is still ahead.
    let s = first;
    for (let t = 1; t <= 6; t++) s = nav.update({ lon: 35.3035, lat: 32.6014, accuracy: 8, time: t * 5000 });
    expect(s.arrived).toBe(false);
    expect(s.offRoute).not.toBeNull();
  });
});

