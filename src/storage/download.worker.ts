/// <reference lib="webworker" />
// Downloads map files into OPFS (CLAUDE.md 7):
//  - resumable with HTTP Range requests after a disconnection,
//  - checked with sha256 at the end,
//  - written through a sync access handle (works in workers on Android Chrome).
import { createSHA256, type IHasher } from "hash-wasm";

export interface WorkerFile {
  url: string;
  /** File name inside OPFS directory `dir`. */
  stored: string;
  bytes: number;
  sha256: string;
}

export type ToWorker = { type: "start"; dir: string; files: WorkerFile[] };

export type FromWorker =
  | { type: "progress"; done: number; total: number }
  | { type: "waiting"; message: string }
  | { type: "verifying"; name: string }
  | { type: "done" }
  | { type: "error"; message: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: FromWorker) => scope.postMessage(m);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const FLUSH_EVERY = 8 * 1024 * 1024;
const READ_CHUNK = 4 * 1024 * 1024;

scope.onmessage = async (ev: MessageEvent<ToWorker>) => {
  if (ev.data.type !== "start") return;
  try {
    await run(ev.data.dir, ev.data.files);
    post({ type: "done" });
  } catch (e) {
    post({ type: "error", message: e instanceof Error ? e.message : String(e) });
  }
};

async function run(dirName: string, files: WorkerFile[]): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle(dirName, { create: true });
  const total = files.reduce((s, f) => s + f.bytes, 0);
  let before = 0; // bytes of files already finished

  for (const f of files) {
    const handle = await dir.getFileHandle(f.stored, { create: true });
    const access = await handle.createSyncAccessHandle();
    try {
      await downloadOne(f, access, (inFile) =>
        post({ type: "progress", done: before + inFile, total }));
      post({ type: "verifying", name: f.stored });
      const hex = await hashFile(access);
      if (hex !== f.sha256) {
        access.truncate(0);
        access.flush();
        throw new Error("corrupt");
      }
    } finally {
      access.close();
    }
    before += f.bytes;
    post({ type: "progress", done: before, total });
  }
}

async function downloadOne(
  f: WorkerFile,
  access: FileSystemSyncAccessHandle,
  progress: (bytesInFile: number) => void,
): Promise<void> {
  let offset = access.getSize();
  if (offset > f.bytes) {
    access.truncate(0);
    offset = 0;
  }
  let failures = 0;
  // Set when the server compresses on the fly: its byte ranges then count
  // compressed bytes, which do not line up with the file, so this file can
  // only be downloaded from the start.
  let noRange = false;
  while (offset < f.bytes) {
    try {
      if (noRange && offset > 0) {
        access.truncate(0);
        offset = 0;
      }
      const headers: HeadersInit = offset > 0 ? { Range: `bytes=${offset}-` } : {};
      const res = await fetch(f.url, { headers, cache: "no-store" });
      const encoding = res.headers.get("Content-Encoding");
      if (res.status === 200 && offset > 0) {
        // Server ignored the Range request: start this file again.
        access.truncate(0);
        offset = 0;
      } else if (res.status === 206) {
        if (encoding && encoding !== "identity") {
          await res.body?.cancel();
          noRange = true;
          continue;
        }
        // From another origin (the Android app) Content-Range is not readable;
        // then the 206 status is all there is to go on.
        const cr = res.headers.get("Content-Range");
        const start = cr === null ? offset : Number(/bytes (\d+)-/.exec(cr)?.[1]);
        if (start !== offset) throw new Error(`range mismatch ${start} != ${offset}`);
      } else if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      if (res.status === 200 && encoding && encoding !== "identity") noRange = true;
      if (!res.body) throw new Error("no body");
      const reader = res.body.getReader();
      let sinceFlush = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        access.write(value, { at: offset });
        offset += value.byteLength;
        sinceFlush += value.byteLength;
        if (sinceFlush >= FLUSH_EVERY) {
          access.flush();
          sinceFlush = 0;
        }
        progress(offset);
        failures = 0;
      }
      access.flush();
      if (offset < f.bytes) throw new Error("connection closed early");
      if (offset > f.bytes) {
        access.truncate(0);
        offset = 0;
        throw new Error("file larger than expected");
      }
    } catch (e) {
      access.flush();
      offset = access.getSize();
      failures++;
      // Online, yet continuing keeps failing: the server may refuse ranged
      // requests from here. Start this file again from the beginning.
      if (offset > 0 && navigator.onLine && failures >= 3) noRange = true;
      post({
        type: "waiting",
        message: navigator.onLine
          ? "החיבור נקטע. ממשיך לבד בעוד כמה שניות."
          : "אין חיבור לאינטרנט. ההורדה תמשיך לבד כשהחיבור יחזור.",
      });
      if (failures > 200) throw e;
      await sleep(Math.min(30_000, 2000 * failures));
    }
  }
}

async function hashFile(access: FileSystemSyncAccessHandle): Promise<string> {
  const hasher: IHasher = await createSHA256();
  hasher.init();
  const size = access.getSize();
  const buf = new Uint8Array(READ_CHUNK);
  for (let at = 0; at < size; at += READ_CHUNK) {
    const n = access.read(buf, { at });
    hasher.update(n === buf.length ? buf : buf.subarray(0, n));
  }
  return hasher.digest("hex");
}
