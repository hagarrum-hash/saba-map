// Small DOM helpers and the icons. Every button has an icon AND a word
// (CLAUDE.md 8.1): use button(), never an icon alone.

type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | boolean | ((e: Event) => void)> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === "function") el.addEventListener(k.replace(/^on/, ""), v as EventListener);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false) el.setAttribute(k, v);
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

export function svg(markup: string, cls = "icon"): SVGElement {
  const t = document.createElement("template");
  t.innerHTML = markup.trim();
  const el = t.content.firstElementChild as SVGElement;
  el.classList.add(...cls.split(" "));
  el.setAttribute("aria-hidden", "true");
  return el;
}

export function button(
  icon: string | null,
  label: string,
  onClick: () => void,
  cls = "btn",
): HTMLButtonElement {
  return h("button", { type: "button", class: cls, onclick: () => onClick() },
    icon ? svg(icon) : null,
    h("span", { class: "label" }, label));
}

const I = (body: string) =>
  `<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ICONS = {
  whereAmI: I('<circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="8"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/>'),
  howFar: I('<path d="M3 17l6-6 4 4 8-8"/><circle cx="3" cy="17" r="1.6" fill="currentColor"/><circle cx="21" cy="7" r="1.6" fill="currentColor"/>'),
  routes: I('<path d="M5 20c0-4 4-4 7-7s2-8 7-9"/><circle cx="5" cy="20" r="2" fill="currentColor"/><circle cx="19" cy="4" r="2" fill="currentColor"/>'),
  help: I('<circle cx="12" cy="12" r="10"/><path d="M9.2 9a3 3 0 0 1 5.6 1.2c0 2-2.8 2.4-2.8 4.3"/><circle cx="12" cy="18" r="0.6" fill="currentColor"/>'),
  emergency: I('<path d="M12 2l10 18H2z" fill="currentColor" stroke="none"/><path d="M12 9v5" stroke="#C40000"/><circle cx="12" cy="17" r="1" fill="#C40000" stroke="none"/>'),
  plus: I('<path d="M12 5v14M5 12h14" stroke-width="3"/>'),
  minus: I('<path d="M5 12h14" stroke-width="3"/>'),
  close: I('<path d="M6 6l12 12M18 6L6 18" stroke-width="2.8"/>'),
  legend: I('<path d="M4 6h3M4 12h3M4 18h3M10 6h10M10 12h10M10 18h10"/>'),
  phone: I('<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z"/>'),
  sms: I('<path d="M4 4h16v12H8l-4 4z"/><path d="M8 9h8M8 12h5"/>'),
  download: I('<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>'),
  check: I('<path d="M4 12l5 5L20 6" stroke-width="3"/>'),
  settings: I('<circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'),
  map: I('<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>'),
  go: I('<path d="M5 12h14M13 6l6 6-6 6" stroke-width="2.6"/>'),
  stop: I('<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor"/>'),
  trash: I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
  file: I('<path d="M6 2h8l4 4v16H6z"/><path d="M14 2v4h4"/>'),
  back: I('<path d="M9 6l6 6-6 6" stroke-width="2.6"/>'),
  gps: I('<circle cx="12" cy="10" r="3"/><path d="M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/>'),
};

/** Full-screen panel over the map, closed by a big "סגור" button (8.1). */
export function openScreen(
  title: string,
  body: Node[],
  opts: { onClose?: () => void; cls?: string; closeLabel?: string } = {},
): { el: HTMLElement; close: () => void } {
  const close = () => {
    el.remove();
    opts.onClose?.();
  };
  document.querySelectorAll(".toast").forEach((t) => t.remove()); // a message must not cover the new screen
  const el = h("section", { class: `screen ${opts.cls ?? ""}`, role: "dialog", "aria-label": title },
    h("header", { class: "screen-head" }, h("h1", {}, title)),
    h("div", { class: "screen-body" }, ...body),
    h("footer", { class: "screen-foot" },
      button(ICONS.close, opts.closeLabel ?? "סגור", close, "btn btn-close")));
  document.body.append(el);
  (el.querySelector(".screen-body") as HTMLElement).scrollTop = 0;
  return { el, close };
}

/** Bottom card over the map (trail card, results). One at a time. */
export function openSheet(body: Node[], opts: { onClose?: () => void } = {}): { el: HTMLElement; close: () => void } {
  document.querySelector(".sheet")?.dispatchEvent(new Event("sheet-close"));
  const close = () => {
    el.remove();
    opts.onClose?.();
  };
  const el = h("div", { class: "sheet", role: "dialog" }, ...body);
  el.addEventListener("sheet-close", close);
  el.append(h("div", { class: "row" }, button(ICONS.close, "סגור", close, "btn btn-close")));
  document.getElementById("app")!.append(el);
  return { el, close };
}

export function closeSheet(): void {
  document.querySelector(".sheet")?.dispatchEvent(new Event("sheet-close"));
}

/** Big confirm dialog. */
export function confirmDialog(text: string, yes: string, no = "לא, חזור"): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (v: boolean) => {
      el.remove();
      resolve(v);
    };
    const el = h("div", { class: "modal", role: "alertdialog" },
      h("div", { class: "modal-box" },
        h("p", { class: "big" }, text),
        h("div", { class: "col" },
          button(ICONS.check, yes, () => done(true), "btn btn-primary"),
          button(ICONS.close, no, () => done(false), "btn"))));
    document.body.append(el);
  });
}

/** Big dialog asking for a short text (a point's name). Null if cancelled. */
export function promptDialog(text: string, ok: string, initial = ""): Promise<string | null> {
  return new Promise((resolve) => {
    const input = h("input", { type: "text", value: initial, class: "prompt-input", "aria-label": text });
    const done = (v: string | null) => { el.remove(); resolve(v); };
    const el = h("div", { class: "modal", role: "dialog" },
      h("div", { class: "modal-box" },
        h("p", { class: "big" }, text),
        h("label", { class: "field" }, input),
        h("div", { class: "col" },
          button(ICONS.check, ok, () => done(input.value.trim() || initial), "btn btn-primary"),
          button(ICONS.close, "ביטול", () => done(null), "btn"))));
    document.body.append(el);
    input.focus();
  });
}

/** Short message on top of the map. */
export function toast(text: string, ms = 5000, cls = ""): void {
  const el = h("div", { class: `toast ${cls}`, role: "status" }, text);
  document.getElementById("app")!.append(el);
  setTimeout(() => el.remove(), ms);
}
