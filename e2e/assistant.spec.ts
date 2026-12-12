// My points, and the route assistant end to end with a simulated Claude API
// (no real key, no cost): the app's tools run for real (place search, route
// planner), only the model's replies are scripted.
import { expect, test, type Page, type Route } from "@playwright/test";

const APP = "http://localhost:4173/saba-map/";

async function mapIdle(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as any).__map;
    return !!m && m.loaded() && m.areTilesLoaded();
  }, null, { timeout: 120_000 });
}

async function install(page: Page) {
  await page.goto(APP);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);
}

async function familySettings(page: Page) {
  await page.getByRole("button", { name: "עזרה" }).click();
  await page.getByRole("button", { name: "הגדרות למשפחה" }).click();
  await page.getByRole("button", { name: "כן, להמשיך" }).click();
}

test("My points: add by tapping the map, then plan a route to it", async ({ page }) => {
  await install(page);
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.36, 32.55], zoom: 15 }));
  await mapIdle(page);
  await familySettings(page);
  await page.getByRole("button", { name: "הוסף נקודה בלחיצה על המפה" }).click();
  await expect(page.getByText("לחצו על המקום במפה")).toBeVisible();
  await page.waitForTimeout(800);
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.locator(".prompt-input").fill("הביצה של צפריר");
  await page.getByRole("button", { name: "שמור את הנקודה" }).click();
  await expect(page.getByText('✓ הנקודה "הביצה של צפריר" נשמרה')).toBeVisible();
  await mapIdle(page);
  // The star icon loads asynchronously: wait until the point is drawn.
  await page.waitForFunction(() => (window as any).__map.queryRenderedFeatures({ layers: ["my-points"] }).length === 1, null, { timeout: 15_000 });
  await page.screenshot({ path: "e2e/screenshots/70-my-point.png" });
  // Tap the star: the point card.
  const p = await page.evaluate(() => {
    const m = (window as any).__map;
    const f = m.queryRenderedFeatures({ layers: ["my-points"] })[0];
    return m.project(f.geometry.coordinates);
  });
  page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
  page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 200)); });
  await page.evaluate(() => window.addEventListener("saba-point-click", () => console.error("POINT CLICK EVENT")));
  const box2 = (await page.locator("#map").boundingBox())!; // the map is smaller again
  await page.mouse.click(box2.x + p.x, box2.y + p.y);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "e2e/screenshots/71-point-click.png" });
  await expect(page.getByRole("heading", { name: "הביצה של צפריר" })).toBeVisible();
  await expect(page.getByRole("button", { name: "תכנן מסלול לכאן מהמקום שלי" })).toBeVisible();
});

test("route assistant: words in, route on the map (simulated Claude)", async ({ page }) => {
  const bodies: any[] = [];
  const tests: any[] = [];
  const reply = (content: unknown[], stop: string) => ({
    id: `msg_${bodies.length}`, type: "message", role: "assistant", model: "claude-opus-5-5",
    content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 20 },
  });
  const cors = {
    "access-control-allow-origin": "*", "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS", "content-type": "application/json",
  };
  await page.route("https://api.anthropic.com/**", async (route: Route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (req.url().includes("/v1/models/")) {
      return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ id: "claude-opus-5-5", type: "model", display_name: "Claude Opus 5.5", created_at: "2026-01-01T00:00:00Z" }) });
    }
    const body = req.postDataJSON();
    const lastUser = JSON.stringify(body.messages.at(-1));
    if (lastUser.includes("בדיקה של המערכת")) {
      // The key check from family settings: same request shape, tiny reply.
      tests.push(body);
      return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(reply([{ type: "text", text: "תקין" }], "end_turn")) });
    }
    bodies.push(body);
    let msg;
    if (bodies.length === 1) {
      msg = reply([{ type: "tool_use", id: "toolu_1", name: "search_places", input: { query: "עין חרוד", around: "anywhere" } }], "tool_use");
    } else if (bodies.length === 2) {
      msg = reply([{ type: "tool_use", id: "toolu_2", name: "plan_route", input: { waypoints: [{ lon: 35.3600, lat: 32.5510 }, { lon: 35.3559, lat: 32.5496 }], out_and_back: true } }], "tool_use");
    } else if (bodies.length === 3) {
      msg = reply([{ type: "tool_use", id: "toolu_3", name: "show_route", input: { route_id: "r1", title: "עין חרוד ובחזרה", explanation: "מסלול קצר אל המעיין ובחזרה." } }], "tool_use");
    } else {
      msg = reply([{ type: "text", text: "הנה המסלול על המפה. בהצלחה!" }], "end_turn");
    }
    return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(msg) });
  });

  await install(page);
  await familySettings(page);
  await page.locator("#api-key").fill("sk-ant-test-not-a-real-key");
  await page.getByRole("button", { name: "שמור מפתח" }).click();
  await expect(page.getByText("✓ המפתח נשמר בטלפון.")).toBeVisible();
  await page.getByRole("button", { name: "בדוק את המפתח" }).click();
  await expect(page.getByText("✓ המפתח עובד, והעוזר מוכן.")).toBeVisible();
  expect(tests[0].model).toBe("claude-opus-5-5");
  expect(tests[0].fallbacks).toBe("default");
  expect(tests[0].tools).toHaveLength(6);
  await page.getByRole("dialog", { name: "הגדרות למשפחה" }).getByRole("button", { name: "סגור" }).click();
  await page.getByRole("dialog", { name: "עזרה" }).getByRole("button", { name: "סגור" }).click();

  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "בקש מסלול במילים" }).click();
  await page.locator("#assistant-input").fill("אני רוצה ללכת לעין חרוד ולחזור");
  await page.screenshot({ path: "e2e/screenshots/80-assistant.png" });
  await page.getByRole("button", { name: "שלח" }).click();

  await expect(page.getByRole("heading", { name: "עין חרוד ובחזרה" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/אורך: [\d.]+ (ק״מ|מטר) לאורך המסלול/)).toBeVisible();
  await page.waitForTimeout(1500);
  const zoom = await page.evaluate(() => (window as any).__map.getZoom());
  expect(zoom).toBeGreaterThan(12); // the map moved to the route
  await page.screenshot({ path: "e2e/screenshots/81-assistant-route.png" });

  // Claude's last reply is on the route card (it carries the warnings).
  await expect(page.locator(".sheet").getByText("הנה המסלול על המפה. בהצלחה!")).toBeVisible();
  // What the app sent to the API.
  expect(bodies[0].system).toBe(bodies[2].system); // fixed for the conversation (cache)
  expect(bodies[0].model).toBe("claude-opus-5-5");
  expect(bodies[0].fallbacks).toBe("default");
  expect(bodies[0].tools.map((t: any) => t.name)).toEqual(
    ["search_places", "my_points", "get_my_location", "trails_near", "plan_route", "show_route"]);
  const searchResult = JSON.parse(bodies[1].messages.at(-1).content[0].content);
  console.log("SEARCH", JSON.stringify(searchResult).slice(0, 600));
  expect(searchResult.matches.some((m: any) => m.name === "עין חרוד")).toBe(true);
  const planResult = JSON.parse(bodies[2].messages.at(-1).content[0].content);
  expect(planResult.route_id).toBe("r1");
  expect(planResult.length_km).toBeGreaterThan(0.5);
  expect(planResult.error).toBeUndefined();
  // The whole assistant turn (with its tool_use block) was sent back.
  expect(bodies[1].messages[1].role).toBe("assistant");

  // The conversation is kept for the next request.
  await page.locator(".sheet").getByRole("button", { name: "סגור" }).click();
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "בקש מסלול במילים" }).click();
  await expect(page.getByText("הנה המסלול על המפה. בהצלחה!")).toBeVisible();
});
