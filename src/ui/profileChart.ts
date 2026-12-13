// Elevation profile of a route (גרף עליות). One series: a 2 px line over a
// light wash, hairline grid, labels in text colour, no legend. A tap or drag
// shows the height at that point in a fixed line above the chart (large text
// for Grandpa, instead of a small floating tooltip).
import type { Profile } from "../elevation";
import { formatDistance } from "../geo";
import { PROFILE } from "../legend";

const W = 360, H = 150, PAD_L = 56, PAD_R = 10, PAD_T = 10, PAD_B = 30;

export function profileChart(p: Profile): { el: HTMLElement; setPosition: (walkedM: number | null) => void } {
  const total = p.d[p.d.length - 1] || 1;
  const lo = Math.floor(p.min / 10) * 10, hi = Math.max(lo + 20, Math.ceil(p.max / 10) * 10);
  const x = (d: number) => PAD_L + ((W - PAD_L - PAD_R) * d) / total;
  const y = (h: number) => PAD_T + ((H - PAD_T - PAD_B) * (hi - h)) / (hi - lo);
  const pts = p.d.map((d, i) => `${x(d).toFixed(1)},${y(p.h[i]).toFixed(1)}`).join(" ");
  const base = y(lo).toFixed(1);
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "profile-svg");
  svg.setAttribute("dir", "ltr");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label",
    `גרף גובה: מ-${p.min} עד ${p.max} מטר. עלייה מצטברת ${p.up} מטר, ירידה ${p.down} מטר, לאורך ${formatDistance(total)}.`);
  svg.innerHTML = `
    <line x1="${PAD_L}" x2="${W - PAD_R}" y1="${y(hi)}" y2="${y(hi)}" class="grid"/>
    <line x1="${PAD_L}" x2="${W - PAD_R}" y1="${base}" y2="${base}" class="grid"/>
    <polygon points="${PAD_L},${base} ${pts} ${x(total).toFixed(1)},${base}" fill="${PROFILE.hex}" fill-opacity="0.12"/>
    <polyline points="${pts}" fill="none" stroke="${PROFILE.hex}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <text x="${PAD_L - 6}" y="${y(hi) + 6}" text-anchor="end" class="axis">${hi}</text>
    <text x="${PAD_L - 6}" y="${y(lo) + 6}" text-anchor="end" class="axis">${lo}</text>
    <text x="${PAD_L}" y="${H - 6}" text-anchor="start" class="axis">התחלה</text>
    <text x="${W - PAD_R}" y="${H - 6}" text-anchor="end" class="axis">${formatDistance(total)}</text>
    <line class="cursor" x1="0" x2="0" y1="${PAD_T}" y2="${base}" visibility="hidden"/>
    <circle class="cursor-dot" r="5" visibility="hidden" fill="${PROFILE.hex}" stroke="#fff" stroke-width="2"/>
    <circle class="me-dot" r="6" visibility="hidden" fill="#1E6FFF" stroke="#fff" stroke-width="2"/>`;
  const readout = document.createElement("p");
  readout.className = "profile-readout";
  readout.textContent = "לחצו על הגרף כדי לראות את הגובה בכל נקודה.";
  const cursor = svg.querySelector(".cursor") as SVGLineElement;
  const dot = svg.querySelector(".cursor-dot") as SVGCircleElement;
  const show = (ev: PointerEvent) => {
    const r = svg.getBoundingClientRect();
    const vx = ((ev.clientX - r.left) / r.width) * W;
    const d = Math.max(0, Math.min(total, ((vx - PAD_L) / (W - PAD_L - PAD_R)) * total));
    let i = 0;
    while (i < p.d.length - 1 && p.d[i + 1] <= d) i++;
    cursor.setAttribute("x1", String(x(p.d[i])));
    cursor.setAttribute("x2", String(x(p.d[i])));
    dot.setAttribute("cx", String(x(p.d[i])));
    dot.setAttribute("cy", String(y(p.h[i])));
    cursor.setAttribute("visibility", "visible");
    dot.setAttribute("visibility", "visible");
    readout.textContent = `גובה ${Math.round(p.h[i])} מטר, אחרי ${formatDistance(p.d[i])} מההתחלה`;
  };
  svg.addEventListener("pointerdown", show);
  svg.addEventListener("pointermove", (ev) => { if (ev.buttons || ev.pointerType === "mouse") show(ev); });
  const el = document.createElement("div");
  el.className = "profile";
  const title = document.createElement("p");
  title.className = "profile-title";
  title.textContent = "גרף גובה (מטר מעל פני הים)";
  el.append(title, svg, readout);
  const me = svg.querySelector(".me-dot") as SVGCircleElement;
  return {
    el,
    setPosition: (walked) => {
      if (walked === null) { me.setAttribute("visibility", "hidden"); return; }
      let i = 0;
      while (i < p.d.length - 1 && p.d[i + 1] <= walked) i++;
      me.setAttribute("cx", String(x(p.d[i])));
      me.setAttribute("cy", String(y(p.h[i])));
      me.setAttribute("visibility", "visible");
    },
  };
}
