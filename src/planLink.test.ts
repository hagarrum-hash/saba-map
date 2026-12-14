import { afterEach, describe, expect, it, vi } from "vitest";
import { createDeduper, createLaunchMemory, linkExplanation, linkTitle, nameAt, parsePlanLink } from "./planLink";
import type { Place } from "./placesSearch";

const L = "sabamap://open?p=32.68661,35.38995&p=32.70000,35.38056";

describe("parsePlanLink", () => {
  it("reads points as [lon, lat], back and km", () => {
    expect(parsePlanLink(`${L}&back=1&km=6`)).toEqual({
      points: [[35.38995, 32.68661], [35.38056, 32.7]], back: true, km: 6 });
  });
  it("one point is allowed (the start is Grandpa's position)", () => {
    expect(parsePlanLink("sabamap://open?p=32.7,35.38056")!.points).toHaveLength(1);
  });
  it("defaults: not out and back, no km", () => {
    expect(parsePlanLink(L)).toMatchObject({ back: false, km: null });
  });
  it("rejects other schemes and hosts, no points, more than 8 points", () => {
    expect(parsePlanLink(L.replace("sabamap:", "https:"))).toBeNull();
    expect(parsePlanLink(L.replace("//open", "//other"))).toBeNull();
    expect(parsePlanLink("sabamap://open?back=1")).toBeNull();
    expect(parsePlanLink("sabamap://open?" + Array(9).fill("p=32.7,35.38").join("&"))).toBeNull();
  });
  it("rejects a point outside Israel or not a number", () => {
    expect(parsePlanLink("sabamap://open?p=40.1,35.3")).toBeNull();
    expect(parsePlanLink("sabamap://open?p=abc,35.3")).toBeNull();
  });
  it("swapped pair (lon,lat) is accepted and swapped", () => {
    expect(parsePlanLink("sabamap://open?p=35.38995,32.68661")!.points[0]).toEqual([35.38995, 32.68661]);
  });
  it("trailing punctuation from markdown is ignored", () => {
    expect(parsePlanLink(`${L}&back=1)`)!.back).toBe(true);
    expect(parsePlanLink(`${L}&km=6.`)!.km).toBe(6);
    expect(parsePlanLink(`${L}**`)!.points).toHaveLength(2);
  });
  it("does not rely on URL host parsing (older Android WebView: empty host)", () => {
    const Real = URL;
    vi.stubGlobal("URL", class extends Real { get host() { return ""; } });
    expect(parsePlanLink(L)!.points).toHaveLength(2);
    expect(parsePlanLink(L.replace("//open", "//openx"))).toBeNull();
  });
  it("a bad km is ignored, the link still works", () => {
    expect(parsePlanLink(`${L}&km=0.1`)!.km).toBeNull();
    expect(parsePlanLink(`${L}&km=99`)!.km).toBeNull();
  });
});

describe("naming and text", () => {
  const places: Place[] = [["עין דבורה", "spring", 35.38056, 32.7, ""], ["חניית הר תבור", "parking", 35.38995, 32.68661, ""]];
  it("nameAt: nearest place within 300 m, else null", () => {
    expect(nameAt([35.3806, 32.7001], places)).toBe("עין דבורה");
    expect(nameAt([35.42, 32.7], places)).toBeNull();
  });
  it("linkTitle: to the last place; out and back; loop", () => {
    expect(linkTitle(["חניית הר תבור", "עין דבורה"], false)).toBe("מסלול מ-Claude: אל עין דבורה");
    expect(linkTitle(["חניית הר תבור", "עין דבורה"], true)).toBe("מסלול מ-Claude: אל עין דבורה ובחזרה");
    expect(linkTitle(["חניית הר תבור", "עין דבורה", "חניית הר תבור"], false)).toBe("מסלול מ-Claude: סיבוב מחניית הר תבור");
  });
  it("linkExplanation: the stops, and a warning only when longer than asked", () => {
    expect(linkExplanation(["חניית הר תבור", "עין דבורה"], 5000, 6)).toBe("דרך: חניית הר תבור ← עין דבורה.");
    expect(linkExplanation(["א", "ב"], 8200, 6)).toBe("דרך: א ← ב. המסלול יצא 8.2 ק״מ לאורך המסלול, יותר מ-6 ק״מ שביקשת.");
    expect(linkExplanation(["א", "ב"], 6200, 6)).not.toMatch(/יותר מ/); // within 5%
  });
});

afterEach(() => { vi.unstubAllGlobals(); });

describe("createLaunchMemory", () => {
  it("a launch link handled before a reload is not handled again; a new one is", () => {
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
    const first = createLaunchMemory(store);
    expect(first.seen("a")).toBe(false);
    first.remember("a");
    const afterReload = createLaunchMemory(store);
    expect(afterReload.seen("a")).toBe(true);
    expect(afterReload.seen("b")).toBe(false);
  });
});

describe("createDeduper", () => {
  it("the same link within 5 s is handled once; later or another link again", () => {
    const ok = createDeduper();
    expect(ok("a", 0)).toBe(true);
    expect(ok("a", 3000)).toBe(false);
    expect(ok("b", 3000)).toBe(true);
    expect(ok("a", 9000)).toBe(true);
  });
});

describe("the Claude project instructions", () => {
  it("their worked example is a link the app accepts", async () => {
    const { readFileSync } = await import("node:fs");
    const txt = readFileSync(new URL("../docs/claude-project/instructions.txt", import.meta.url), "utf-8");
    const links = txt.match(/https:\/\/hagarrum-hash\.github\.io\/saba-map\/open\.html\?p=3\S+/g) ?? [];
    expect(links).toHaveLength(1);
    const app = links[0].replace("https://hagarrum-hash.github.io/saba-map/open.html", "sabamap://open");
    expect(parsePlanLink(app)).toEqual({ points: [[35.38995, 32.68661], [35.38056, 32.7]], back: true, km: 5 });
  });
  it("say that a single point means a route from where Grandpa stands, so the start is always given", async () => {
    const { readFileSync } = await import("node:fs");
    const txt = readFileSync(new URL("../docs/claude-project/instructions.txt", import.meta.url), "utf-8");
    expect(txt).toMatch(/נקודה אחת בלבד.*רק אם סבא כבר נמצא שם/);
  });
});
