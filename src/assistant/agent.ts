// The route assistant (next version, DECISIONS.md): Grandpa writes what he
// wants, Claude finds the places and asks the app to plan the route. Every
// distance comes from the app's own planner (plan_route), never from Claude.
//
// Runs in the browser with the family's own API key, which is kept only on
// this phone (localStorage). Needs internet.
import Anthropic from "@anthropic-ai/sdk";
import { getApiKey, setApiKey } from "./key";
import { airDistanceM, estimateMinutes, formatDistance, formatDuration, type LonLat } from "../geo";
import { INT_TRAIL, TRAIL_COLORS, type TrailColorKey } from "../legend";
import type { Locator } from "../location";
import type { MyPoint } from "../points";
import { MARKED } from "../routing/graph";
import type { Router } from "../routing/router";
import { profileOf, type Heights } from "../elevation";

export const MODEL = "claude-opus-5-5";
export { getApiKey, setApiKey };

export function makeClient(key: string): Anthropic {
  // The key belongs to the family and lives only on this phone.
  return new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2 });
}

/** [name, kind, lon, lat, name_en] from pipeline/places.py */
export type Place = [string, string, number, number, string];

export interface TrailInfo {
  id: number; name: string; color: string; is_int: number; length_km: number;
  bbox: [number, number, number, number];
}

export interface AssistantDeps {
  locator: Locator;
  router: Router | null;
  places: () => Promise<Place[]>;
  trails: Map<number, TrailInfo>;
  points: () => Promise<MyPoint[]>;
  paceKmh: () => number;
  heights: Heights | null;
}

export interface ShownRoute {
  coords: LonLat[]; lengthM: number; byClass: number[]; snapM: number[]; outAndBack: boolean;
  title: string; explanation: string;
}

interface Planned { coords: LonLat[]; lengthM: number; byClass: number[]; snapM: number[]; outAndBack: boolean }

type Tool = Anthropic.Beta.Messages.BetaTool;
const obj = (properties: Record<string, unknown>, required: string[]) =>
  ({ type: "object" as const, properties, required, additionalProperties: false });
const lonlat = obj({ lon: { type: "number" }, lat: { type: "number" } }, ["lon", "lat"]);

export const TOOLS: Tool[] = [
  {
    name: "search_places",
    description: "Find named places on the offline map of Israel: towns, villages, springs, peaks, viewpoints, reserves, ruins, streams, parking. Search in Hebrew (or English). Returns up to 8 matches with coordinates. Use around='my_location' to sort by distance from Grandpa.",
    input_schema: obj({
      query: { type: "string", description: "Place name or part of it, e.g. 'עין חרוד' or 'תבור'" },
      around: { type: "string", enum: ["my_location", "anywhere"] },
    }, ["query", "around"]),
    strict: true,
  },
  {
    name: "my_points",
    description: "Points the family saved for Grandpa ('הנקודות שלי'), with names and coordinates. Check these when he names a place that search_places does not find.",
    input_schema: obj({}, []),
    strict: true,
  },
  {
    name: "get_my_location",
    description: "Grandpa's current GPS position. Use when he says 'from here', 'ממני', 'מכאן' or does not name a start.",
    input_schema: obj({}, []),
    strict: true,
  },
  {
    name: "trails_near",
    description: "Marked hiking trails near a point: name, colour (in Hebrew) and full length.",
    input_schema: obj({
      lon: { type: "number" }, lat: { type: "number" },
      radius_km: { type: "number", description: "1 to 15" },
    }, ["lon", "lat", "radius_km"]),
    strict: true,
  },
  {
    name: "plan_route",
    description: "Plan a walking route on the offline network through the given points in order (2 to 8), preferring marked trails. Returns a route_id with its real length along the route, walking time and the share on marked trails. Set out_and_back to walk back the same way to the start.",
    input_schema: obj({
      waypoints: { type: "array", items: lonlat, description: "2 to 8 points, in walking order" },
      out_and_back: { type: "boolean" },
    }, ["waypoints", "out_and_back"]),
    strict: true,
  },
  {
    name: "show_route",
    description: "Show a planned route to Grandpa on the map, with a short Hebrew title and explanation. Call exactly once, for the route he should walk.",
    input_schema: obj({
      route_id: { type: "string" },
      title: { type: "string", description: "Short Hebrew title, e.g. 'מעין חרוד ובחזרה'" },
      explanation: { type: "string", description: "One or two short Hebrew sentences: where it starts and goes. Use only numbers from plan_route." },
    }, ["route_id", "title", "explanation"]),
    strict: true,
  },
];

/** Fixed for a whole conversation (it is the cached prefix); the current
 *  time goes into each of Grandpa's messages instead. */
export function systemPrompt(pace: number): string {
  return `You are the route assistant inside "מפה", an offline hiking map used in Israel by an elderly man, Grandpa ("סבא"). He writes in Hebrew, sometimes briefly or with typos, sometimes by voice typing.

Reply in simple, warm Hebrew, addressing him in masculine singular. Keep every reply short: two to four short sentences, no markdown, no lists.

Your job is to understand the walk he wants and put it on the map:
- Find places with search_places, my_points or trails_near. Never guess coordinates.
- Plan with plan_route. Never state a distance or a time that did not come from plan_route.
- When a route fits, call show_route once. Put everything he must know in its explanation: where it starts, the length and time from plan_route, and any warning (low share of marked trails, a length different from what he asked, water and daylight). Then finish with one short sentence.
- plan_route gives the climb (climb_m) and a walking time that includes it. If it says walking_time_excludes_climb, there is no height data: then say a climb will take longer.
- Prefer marked trails. If marked_trail_percent is under 50, say so plainly.
- If he asks for a length (for example 5 ק״מ), aim within about 20%, for example an out-and-back to a spring or viewpoint. Make at most three plan_route attempts, then show the closest one and say how it differs.
- If he names no place and no start, use get_my_location. If the request is still unclear, ask one short question instead of guessing.
- His walking pace is ${pace} km/h on flat ground; plan_route already gives the time.
- Safety: the map does not know closed areas (firing zones, reserve opening hours). For walks over three hours, or in the heat of the day, add one short reminder about water and returning before dark.
- Each of his messages starts with the current day and time in brackets.`;
}

const norm = (s: string) => s.replace(/[֑-ׇ]/g, "").replace(/["'׳״`\-–]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();

const KIND_HE: Record<string, string> = {
  town: "עיר", village: "יישוב", locality: "מקום", peak: "פסגה", spring: "מעיין", cave: "מערה",
  water: "מים", landform: "תוואי שטח", waterfall: "מפל", stream: "נחל", viewpoint: "תצפית",
  camp: "חניון", attraction: "אתר", ruins: "עתיקות", reserve: "שמורה או גן", parking: "חניה",
  drinking_water: "מי שתייה", my_point: "נקודה שלי",
};

export class Assistant {
  readonly messages: Anthropic.Beta.Messages.BetaMessageParam[] = [];
  private planned = new Map<string, Planned>();
  private counter = 0;
  private client: Anthropic | null = null;
  private system: string | null = null;
  private shownThisTurn = false;

  constructor(private deps: AssistantDeps, private onShow: (r: ShownRoute) => void) {}

  private me(): LonLat | null {
    const f = this.deps.locator.fix;
    return f ? [f.lon, f.lat] : null;
  }

  async runTool(name: string, input: Record<string, unknown>): Promise<unknown> {
    switch (name) {
      case "search_places": {
        const q = norm(String(input.query ?? ""));
        if (!q) return { matches: [] };
        const words = q.split(" ");
        const me = input.around === "my_location" ? this.me() : null;
        const pts = (await this.deps.points()).map((p) => [p.name, "my_point", p.lon, p.lat, ""] as Place);
        const scored: { p: Place; score: number; d: number }[] = [];
        for (const p of [...pts, ...(await this.deps.places())]) {
          const n = norm(p[0]), e = norm(p[4]);
          let score = 0;
          if (n === q || e === q) score = 4;
          else if (n.startsWith(q) || e.startsWith(q)) score = 3;
          else if (n.includes(q) || e.includes(q)) score = 2;
          else if (words.every((w) => n.includes(w) || e.includes(w))) score = 1;
          if (!score) continue;
          if (p[1] === "my_point") score += 1;
          scored.push({ p, score, d: me ? airDistanceM(me, [p[2], p[3]]) : 0 });
        }
        scored.sort((a, b) => b.score - a.score || a.d - b.d);
        if (me) scored.sort((a, b) => (b.score >= 2 ? 1 : 0) - (a.score >= 2 ? 1 : 0) || a.d - b.d);
        return {
          matches: scored.slice(0, 8).map(({ p, d }) => ({
            name: p[0], kind: KIND_HE[p[1]] ?? p[1], lon: p[2], lat: p[3],
            ...(me ? { km_from_grandpa: Math.round(d / 100) / 10 } : {}),
          })),
        };
      }
      case "my_points":
        return { points: (await this.deps.points()).map((p) => ({ name: p.name, lon: p.lon, lat: p.lat })) };
      case "get_my_location": {
        const f = this.deps.locator.fix;
        if (!f) {
          void this.deps.locator.start();
          return { error: "No GPS position yet. Ask Grandpa where he is starting, or to press 'איפה אני?' outdoors." };
        }
        return { lon: f.lon, lat: f.lat, accuracy_m: Math.round(f.accuracy) };
      }
      case "trails_near": {
        const lon = Number(input.lon), lat = Number(input.lat);
        const r = Math.min(15, Math.max(1, Number(input.radius_km) || 3)) * 1000;
        const out: { name: string; colour: string; length_km: number; km_away: number }[] = [];
        for (const t of this.deps.trails.values()) {
          const cx = Math.min(Math.max(lon, t.bbox[0]), t.bbox[2]), cy = Math.min(Math.max(lat, t.bbox[1]), t.bbox[3]);
          const d = airDistanceM([lon, lat], [cx, cy]);
          if (d > r) continue;
          const colour = t.is_int ? INT_TRAIL.labelHe : (TRAIL_COLORS[t.color as TrailColorKey] ?? TRAIL_COLORS.other).trailHe;
          out.push({ name: t.name || colour, colour, length_km: t.length_km, km_away: Math.round(d / 100) / 10 });
        }
        out.sort((a, b) => a.km_away - b.km_away);
        return { trails: out.slice(0, 10) };
      }
      case "plan_route": {
        if (!this.deps.router) return { error: "Route planning needs a map update on this phone." };
        const wps = (input.waypoints as { lon: number; lat: number }[] | undefined) ?? [];
        if (wps.length < 2 || wps.length > 8) return { error: "Give 2 to 8 waypoints." };
        const r = await this.deps.router.route(wps.map((w) => [w.lon, w.lat] as LonLat));
        if (!r.ok) {
          return { error: r.reason === "far"
            ? `Waypoint ${r.index + 1} is more than 600 m from any path or road on the map.`
            : `Waypoint ${r.index + 1} is not connected to the previous one by paths on the map.` };
        }
        let { coords, lengthM, byClass } = r;
        if (input.out_and_back) {
          coords = [...coords, ...[...coords].reverse().slice(1)];
          lengthM *= 2;
          byClass = byClass.map((m) => m * 2);
        }
        const id = `r${++this.counter}`;
        this.planned.set(id, { coords, lengthM, byClass, snapM: r.snapM, outAndBack: !!input.out_and_back });
        const prof = this.deps.heights ? await profileOf(this.deps.heights, coords) : null;
        return {
          route_id: id,
          length_km: Math.round(lengthM / 100) / 10,
          length_he: formatDistance(lengthM),
          walking_time_he: formatDuration(estimateMinutes(lengthM, prof?.up ?? 0, this.deps.paceKmh())),
          ...(prof
            ? { climb_m: prof.up, descent_m: prof.down, lowest_m: prof.min, highest_m: prof.max, walking_time_includes_climb: true }
            : { walking_time_excludes_climb: true }),
          marked_trail_percent: Math.round((100 * byClass[MARKED]) / Math.max(1, lengthM)),
          start_off_path_m: Math.round(r.snapM[0]),
          end_off_path_m: Math.round(r.snapM[r.snapM.length - 1]),
        };
      }
      case "show_route": {
        const p = this.planned.get(String(input.route_id));
        if (!p) return { error: "Unknown route_id. Call plan_route first." };
        this.shownThisTurn = true;
        this.onShow({ ...p, title: String(input.title ?? "המסלול"), explanation: String(input.explanation ?? "") });
        return { shown: true };
      }
      default:
        return { error: `Unknown tool ${name}` };
    }
  }

  /** One message from Grandpa; resolves with Claude's final text and whether
   *  a route was put on the map during this message. */
  async send(text: string, progress: (step: string) => void): Promise<{ text: string; shown: boolean }> {
    const key = getApiKey();
    if (!key) throw new Error("no-key");
    this.client ??= makeClient(key);
    this.system ??= systemPrompt(this.deps.paceKmh());
    this.shownThisTurn = false;
    const now = new Date().toLocaleString("he-IL", { weekday: "long", hour: "2-digit", minute: "2-digit" });
    this.messages.push({ role: "user", content: `[${now}] ${text}` });
    const done = (t: string) => ({
      text: t || (this.shownThisTurn ? "המסלול על המפה." : "לא הצלחתי להציע מסלול. נסה לכתוב שם של מקום או לבקש אחרת."),
      shown: this.shownThisTurn,
    });
    for (let turn = 0; turn < 12; turn++) {
      progress(turn === 0 ? "חושב..." : "ממשיך לתכנן...");
      const response = await this.client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium" },
        system: this.system,
        tools: TOOLS,
        messages: this.messages,
      });
      // Keep the whole assistant turn (thinking blocks included) for the next request.
      this.messages.push({ role: "assistant", content: response.content });
      const say = response.content
        .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === "text")
        .map((b) => b.text).join("\n").trim();
      if (response.stop_reason === "refusal") return done(say || "סליחה, אני לא יכול לעזור בבקשה הזו.");
      if (response.stop_reason === "pause_turn") continue;
      const calls = response.content.filter(
        (b): b is Anthropic.Beta.Messages.BetaToolUseBlock => b.type === "tool_use");
      if (response.stop_reason !== "tool_use" || !calls.length) return done(say);
      const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
      for (const c of calls) {
        progress(c.name === "plan_route" ? "מתכנן מסלול בשבילים..." : c.name === "search_places" ? "מחפש את המקום במפה..." : "בודק...");
        let out: unknown;
        try {
          out = await this.runTool(c.name, (c.input ?? {}) as Record<string, unknown>);
        } catch (e) {
          out = { error: e instanceof Error ? e.message : String(e) };
        }
        const isError = typeof out === "object" && out !== null && "error" in out;
        results.push({ type: "tool_result", tool_use_id: c.id, content: JSON.stringify(out), ...(isError ? { is_error: true } : {}) });
      }
      this.messages.push({ role: "user", content: results });
    }
    return done("לקח לי יותר מדי צעדים. נסה לבקש שוב, במילים אחרות.");
  }
}

/** Family settings check: one small request with exactly the assistant's
 *  settings (model, fallbacks, effort, tools). Resolves with "" when it works,
 *  otherwise the API's own error text. */
export async function testAssistantRequest(key: string): Promise<string> {
  try {
    const r = await makeClient(key).beta.messages.create({
      model: MODEL,
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system: systemPrompt(4),
      tools: TOOLS,
      messages: [{ role: "user", content: "בדיקה של המערכת. ענה במילה אחת: תקין" }],
    });
    return r.stop_reason === "refusal" ? "refusal" : "";
  } catch (e) {
    if (e instanceof Anthropic.APIError) return `${e.status ?? ""} ${e.message}`.trim();
    throw e;
  }
}

/** Hebrew message for an error from send(). */
export function errorMessage(e: unknown): string {
  if (e instanceof Error && e.message === "no-key") return "העוזר עוד לא הופעל. בן משפחה צריך להכניס מפתח בהגדרות למשפחה.";
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return "המפתח של העוזר לא תקין. בקשו מבן משפחה לבדוק אותו בהגדרות למשפחה.";
  if (e instanceof Anthropic.RateLimitError) return "העוזר עמוס כרגע, או שנגמרה מכסת השימוש. נסה שוב עוד כמה דקות.";
  if (e instanceof Anthropic.APIConnectionError) return "אין חיבור לאינטרנט. את המסלול אפשר לתכנן גם לבד: 'תכנן מסלול חדש'.";
  if (e instanceof Anthropic.APIError) return "העוזר לא זמין כרגע. נסה שוב מאוחר יותר.";
  return "משהו השתבש. נסה שוב.";
}
