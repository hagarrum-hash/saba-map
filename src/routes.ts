// "המסלולים שלי" (CLAUDE.md 8.6): GPX routes kept in IndexedDB on the phone.
import { gpx } from "@tmcw/togeojson";
import { NS } from "./config";
import { lineLengthM, type LonLat } from "./geo";

export interface Route {
  id: string;
  name: string;
  coords: LonLat[];
  lengthM: number;
  /** Total climb in metres, from the GPX elevations when present. */
  ascentM: number | null;
  created: number;
}

/** Waypoints (<wpt>) of a GPX file, for My points. */
export function parseGpxWaypoints(text: string): { name: string; lon: number; lat: number }[] {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) return [];
  return gpx(doc).features
    .filter((f) => f.geometry?.type === "Point")
    .map((f, i) => {
      const [lon, lat] = (f.geometry as { coordinates: number[] }).coordinates;
      const name = typeof f.properties?.name === "string" && f.properties.name ? f.properties.name : `נקודה ${i + 1}`;
      return { name, lon, lat };
    });
}

/** Read a GPX file: the first track or route, joined into one line. */
export function parseGpx(text: string, fallbackName: string): Omit<Route, "id" | "created"> {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("not-gpx");
  const fc = gpx(doc);
  const coords3: number[][] = [];
  let name = "";
  for (const f of fc.features) {
    const g = f.geometry;
    if (!g) continue;
    let parts: number[][][] = [];
    if (g.type === "LineString") parts = [g.coordinates];
    else if (g.type === "MultiLineString") parts = g.coordinates;
    else continue;
    if (!name && typeof f.properties?.name === "string") name = f.properties.name;
    for (const p of parts) coords3.push(...p);
    if (coords3.length) break; // first track only
  }
  if (coords3.length < 2) throw new Error("no-track");
  const coords = coords3.map((c) => [c[0], c[1]] as LonLat);
  let ascent: number | null = null;
  if (coords3.every((c) => c.length > 2 && Number.isFinite(c[2]))) {
    ascent = 0;
    // Ignore tiny ups and downs (GPS noise): count climbs of 3 m or more.
    let low = coords3[0][2];
    for (const c of coords3) {
      if (c[2] < low) low = c[2];
      else if (c[2] - low >= 3) {
        ascent += c[2] - low;
        low = c[2];
      }
    }
  }
  return {
    name: name || fallbackName.replace(/\.gpx$/i, ""),
    coords,
    lengthM: lineLengthM(coords),
    ascentM: ascent === null ? null : Math.round(ascent),
  };
}

const DB = `${NS}-db`;
const STORE = "routes";

/** Version 2 added the "points" store (My points). */
export function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains("points")) db.createObjectStore("points", { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listRoutes(): Promise<Route[]> {
  const all = await tx<Route[]>("readonly", (s) => s.getAll() as IDBRequest<Route[]>);
  return all.sort((a, b) => b.created - a.created);
}

export async function saveRoute(r: Omit<Route, "id" | "created">): Promise<Route> {
  const route: Route = { ...r, id: crypto.randomUUID(), created: Date.now() };
  await tx("readwrite", (s) => s.put(route));
  return route;
}

export async function updateRoute(r: Route): Promise<void> {
  await tx("readwrite", (s) => s.put(r));
}

export async function deleteRoute(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id));
}
