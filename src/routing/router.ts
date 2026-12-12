// Main-thread side of the route planner. The network (about 37 MB in memory)
// is loaded only when planning is first used.
import type { LonLat } from "../geo";
import type { RouteResult } from "./graph";
import type { FromRouter, ToRouter } from "./router.worker";

export class Router {
  private worker: Worker | null = null;
  private ready: Promise<void> | null = null;
  private nextId = 1;
  private waiting = new Map<number, (r: RouteResult) => void>();

  constructor(private file: File) {}

  /** Start loading in the background; resolves when planning is possible. */
  load(): Promise<void> {
    if (this.ready) return this.ready;
    this.worker = new Worker(new URL("./router.worker.ts", import.meta.url), { type: "module" });
    this.ready = new Promise<void>((resolve, reject) => {
      this.worker!.onmessage = (ev: MessageEvent<FromRouter>) => {
        const m = ev.data;
        if (m.type === "ready") resolve();
        else if (m.type === "error") reject(new Error(m.message));
        else if (m.type === "result") {
          this.waiting.get(m.id)?.(m.result);
          this.waiting.delete(m.id);
        }
      };
      this.worker!.onerror = (e) => reject(new Error(e.message));
      this.worker!.postMessage({ type: "load", file: this.file } satisfies ToRouter);
    });
    this.ready.catch(() => { this.ready = null; this.worker?.terminate(); this.worker = null; });
    return this.ready;
  }

  async route(points: LonLat[], maxSnapM = 600): Promise<RouteResult> {
    await this.load();
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.worker!.postMessage({ type: "route", id, points, maxSnapM } satisfies ToRouter);
    });
  }
}
