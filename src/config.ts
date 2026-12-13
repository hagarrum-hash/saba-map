// Shared constants.
//
// Every key in localStorage / IndexedDB / OPFS starts with "saba-map": all
// sites under hagarrum-hash.github.io share one storage origin on the phone.
export const NS = "saba-map";

/** Base URL of the app, e.g. "/saba-map/" (from vite.config.ts). */
export const BASE = import.meta.env.BASE_URL;

/** Absolute URL for a file under public/. */
export function assetUrl(path: string): string {
  return new URL(BASE + path, location.href).href;
}

/** Where the map data is downloaded from. The Android app bundles only the
 *  app itself and downloads the data from the published site. */
export const DATA_BASE: string = import.meta.env.VITE_DATA_BASE || "";

export function dataUrl(path: string): string {
  return DATA_BASE ? new URL(path, DATA_BASE).href : assetUrl(path);
}

export const APP_VERSION = __APP_VERSION__;

/** Location accuracy worse than this shows "המיקום לא מדויק כרגע" (8.2). */
export const POOR_ACCURACY_M = 50;

/** Debug mode (?debug=1): simulated walk. Hidden in normal use. */
export const DEBUG = new URLSearchParams(location.search).get("debug") === "1";

declare global {
  const __APP_VERSION__: string;
}
