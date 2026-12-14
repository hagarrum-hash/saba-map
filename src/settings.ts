// Settings kept only on this phone (localStorage). The emergency contact never
// leaves the phone: it is not in the code and not on GitHub (CLAUDE.md 4.5).
import { NS } from "./config";

export type TextSize = "large" | "xlarge";

export interface Settings {
  textSize: TextSize;
  paceKmh: number;
  offRouteMeters: number;
  offRouteSeconds: number;
  contactName: string;
  contactPhone: string;
  /** Address of Grandpa's Claude project (https://claude.ai/...), only on this phone */
  claudeProjectUrl: string;
  firstRunDone: boolean;
}

// Defaults from DECISIONS.md: very large text, 4 km/h.
export const DEFAULTS: Settings = {
  textSize: "xlarge",
  paceKmh: 4,
  offRouteMeters: 40,
  offRouteSeconds: 20,
  contactName: "",
  contactPhone: "",
  claudeProjectUrl: "",
  firstRunDone: false,
};

const KEY = `${NS}:settings`;

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const next = { ...loadSettings(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  applyTextSize(next.textSize);
  return next;
}

export function applyTextSize(size: TextSize): void {
  document.documentElement.dataset.textSize = size;
}
