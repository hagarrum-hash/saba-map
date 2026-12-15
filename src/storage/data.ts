// Map data on the phone: the manifest, what is installed, and OPFS access.
// Big .pmtiles files live in OPFS, not in the service worker cache (CLAUDE.md 7).
import { NS, dataUrl } from "../config";
import type { FromWorker, WorkerFile } from "./download.worker";

export type Role = "basemap" | "trails" | "pois" | "pois-index" | "streams" | "hikes" | "trails-index" | "routing" | "places" | "elevation" | "contours";

export interface ManifestFile {
  name: string;
  /** Served file name when it differs from name (big files get ".zip" so the
   *  host does not compress them and Range requests keep working). */
  url?: string;
  role: Role;
  bytes: number;
  sha256: string;
  data_date: string;
}

export interface Manifest {
  version: string;
  region: { name: string; bbox: [number, number, number, number] };
  files: ManifestFile[];
}

export interface InstalledFile extends ManifestFile {
  /** Name in OPFS: hash prefix + name, so an update never overwrites a file in use. */
  stored: string;
}

export interface Installed {
  version: string;
  region: Manifest["region"];
  files: InstalledFile[];
}

const STATE_KEY = `${NS}:data`;
const DIR = NS;

export const mb = (bytes: number) => Math.max(1, Math.round(bytes / 1024 / 1024));

export function totalBytes(m: Manifest): number {
  return m.files.reduce((s, f) => s + f.bytes, 0);
}

/** Bytes still to download for this manifest (files not yet on the phone). */
export function missingBytes(m: Manifest): number {
  const have = new Set((loadInstalled()?.files ?? []).map((f) => f.stored));
  return m.files.filter((f) => !have.has(storedName(f))).reduce((s, f) => s + f.bytes, 0);
}

export function storedName(f: ManifestFile): string {
  return `${f.sha256.slice(0, 16)}-${f.name}`;
}

/** The newest manifest from the server, or null when offline. */
export async function fetchManifest(): Promise<Manifest | null> {
  try {
    const res = await fetch(dataUrl("data/manifest.json"), { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as Manifest;
  } catch {
    return null;
  }
}

export function loadInstalled(): Installed | null {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    return raw ? (JSON.parse(raw) as Installed) : null;
  } catch {
    return null;
  }
}

async function dataDir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(DIR, { create: true });
}

/** Files of the installed data, checked to exist with the right size. */
export async function openInstalled(inst: Installed): Promise<Map<Role, File> | null> {
  try {
    const dir = await dataDir();
    const out = new Map<Role, File>();
    for (const f of inst.files) {
      const file = await (await dir.getFileHandle(f.stored)).getFile();
      if (file.size !== f.bytes) return null;
      out.set(f.role, file);
    }
    return out;
  } catch {
    return null;
  }
}

export interface SpaceCheck {
  ok: boolean;
  freeBytes: number | null;
}

export async function checkSpace(needBytes: number): Promise<SpaceCheck> {
  try {
    const est = await navigator.storage.estimate();
    if (est.quota == null || est.usage == null) return { ok: true, freeBytes: null };
    const free = est.quota - est.usage;
    return { ok: free > needBytes * 1.1, freeBytes: free };
  } catch {
    return { ok: true, freeBytes: null };
  }
}

export async function storageUse(): Promise<{ used: number | null; free: number | null }> {
  try {
    const est = await navigator.storage.estimate();
    return {
      used: est.usage ?? null,
      free: est.quota != null && est.usage != null ? est.quota - est.usage : null,
    };
  } catch {
    return { used: null, free: null };
  }
}

export type DownloadEvent = FromWorker;

/** Download every file of the manifest not yet on the phone. Resolves when
 *  all files are verified; the new data is then marked installed. */
export function downloadData(
  m: Manifest,
  onEvent: (e: DownloadEvent) => void,
): { done: Promise<void>; cancel: () => void } {
  const worker = new Worker(new URL("./download.worker.ts", import.meta.url), { type: "module" });
  // Files already on the phone and checked (same content) are not downloaded again.
  const have = new Set((loadInstalled()?.files ?? []).map((f) => f.stored));
  const files: WorkerFile[] = m.files.filter((f) => !have.has(storedName(f))).map((f) => ({
    url: dataUrl(`data/${f.url ?? f.name}`) + `?v=${f.sha256.slice(0, 16)}`,
    stored: storedName(f),
    bytes: f.bytes,
    sha256: f.sha256,
  }));
  let cancel = () => worker.terminate();
  const done = new Promise<void>((resolve, reject) => {
    cancel = () => {
      worker.terminate();
      reject(new Error("cancelled"));
    };
    worker.onmessage = async (ev: MessageEvent<FromWorker>) => {
      onEvent(ev.data);
      if (ev.data.type === "done") {
        worker.terminate();
        const inst: Installed = {
          version: m.version,
          region: m.region,
          files: m.files.map((f) => ({ ...f, stored: storedName(f) })),
        };
        localStorage.setItem(STATE_KEY, JSON.stringify(inst));
        await removeUnused(inst);
        resolve();
      } else if (ev.data.type === "error") {
        worker.terminate();
        reject(new Error(ev.data.message));
      }
    };
    worker.onerror = (e) => {
      worker.terminate();
      reject(new Error(e.message));
    };
    worker.postMessage({ type: "start", dir: DIR, files });
  });
  return { done, cancel: () => cancel() };
}

/** Ask Android not to delete the map when the phone fills up. */
export async function requestPersist(): Promise<boolean> {
  try {
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

/** Delete files of older data versions (keeps partial downloads of the
 *  current manifest so they can resume). */
async function removeUnused(inst: Installed): Promise<void> {
  const keep = new Set(inst.files.map((f) => f.stored));
  const dir = await dataDir();
  const names: string[] = [];
  for await (const name of dir.keys() as AsyncIterable<string>) names.push(name);
  for (const name of names) {
    if (!keep.has(name)) await dir.removeEntry(name).catch(() => undefined);
  }
}

/** Delete all map data (family settings). */
export async function deleteAllData(): Promise<void> {
  localStorage.removeItem(STATE_KEY);
  const root = await navigator.storage.getDirectory();
  await root.removeEntry(DIR, { recursive: true }).catch(() => undefined);
}
