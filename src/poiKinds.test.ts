import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { POI_ORDER, POI_TYPES } from "./legend";

describe("kinds of points", () => {
  it("the app knows every kind the map build writes, and no other", () => {
    const py = readFileSync(new URL("../pipeline/poi_kinds.py", import.meta.url), "utf-8");
    const kinds = new Set([...py.matchAll(/return (?:None if [^\n]* else )?"([a-z_]+)"/g)].map((m) => m[1]));
    expect([...kinds].sort()).toEqual([...POI_ORDER].sort());
    for (const k of POI_ORDER) expect(POI_TYPES[k].labelHe).toBeTruthy();
  });
});
