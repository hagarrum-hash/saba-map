// Scale bar (CLAUDE.md 8.1): recomputed on every move by converting two screen
// points to coordinates (map.unproject) and measuring between them with Turf.
// No formula and no built-in control.
import type { Map as MlMap } from "maplibre-gl";
import { airDistanceM } from "./geo";

const NICE = [10, 20, 50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10_000, 20_000, 50_000, 100_000, 200_000];

/** Largest round length that fits in maxPx, given metres per maxPx. */
export function niceScale(metersAcross: number, maxPx: number): { meters: number; px: number } {
  let meters = NICE[0];
  for (const n of NICE) if (n <= metersAcross) meters = n;
  return { meters, px: Math.round((maxPx * meters) / metersAcross) };
}

export function scaleLabel(meters: number): string {
  return meters < 1000 ? `${meters} מטר` : `${meters / 1000} ק״מ`;
}

/** Metres between two screen points `px` apart, across the middle of the map. */
export function metersAcross(map: MlMap, px: number): number {
  const c = map.getContainer();
  const y = c.clientHeight / 2;
  const x0 = Math.max(0, c.clientWidth / 2 - px / 2);
  const a = map.unproject([x0, y]);
  const b = map.unproject([x0 + px, y]);
  return airDistanceM([a.lng, a.lat], [b.lng, b.lat]);
}

export function mountScaleBar(map: MlMap, host: HTMLElement): void {
  const bar = document.createElement("div");
  bar.className = "scale-bar";
  const label = document.createElement("div");
  label.className = "scale-label";
  host.append(label, bar);
  const update = () => {
    const maxPx = Math.min(150, Math.max(80, host.clientWidth - 16));
    const s = niceScale(metersAcross(map, maxPx), maxPx);
    bar.style.width = `${s.px}px`;
    label.textContent = scaleLabel(s.meters);
    host.dataset.meters = String(s.meters);
    host.dataset.px = String(s.px);
  };
  map.on("move", update);
  map.on("resize", update);
  map.once("load", update);
  update();
}
