/// <reference lib="webworker" />
// Holds the walking network in its own thread, so planning never freezes the map.
import { parseGraph, planRoute, Planner, type RouteResult } from "./graph";
import type { LonLat } from "../geo";

export type ToRouter =
  | { type: "load"; file: File }
  | { type: "route"; id: number; points: LonLat[]; maxSnapM?: number };

export type FromRouter =
  | { type: "ready"; nodes: number; edges: number }
  | { type: "error"; message: string }
  | { type: "result"; id: number; result: RouteResult };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let planner: Planner | null = null;

scope.onmessage = async (ev: MessageEvent<ToRouter>) => {
  const m = ev.data;
  try {
    if (m.type === "load") {
      const stream = m.file.stream().pipeThrough(new DecompressionStream("gzip"));
      const buf = await new Response(stream).arrayBuffer();
      const g = parseGraph(buf);
      planner = new Planner(g);
      scope.postMessage({ type: "ready", nodes: g.nodes, edges: g.edges } satisfies FromRouter);
    } else if (m.type === "route") {
      if (!planner) throw new Error("not loaded");
      scope.postMessage({ type: "result", id: m.id, result: planRoute(planner, m.points, m.maxSnapM) } satisfies FromRouter);
    }
  } catch (e) {
    scope.postMessage({ type: "error", message: e instanceof Error ? e.message : String(e) } satisfies FromRouter);
  }
};
