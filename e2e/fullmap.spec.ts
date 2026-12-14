// The route full screen after planning (only the map, a narrow bar) and
// navigation in a narrow bar at the bottom. The emergency button stays.
import { expect, test, type Page } from "@playwright/test";

const APP = "http://localhost:4173/saba-map/";
const L = "sabamap://open?p=32.68661,35.38995&p=32.70000,35.38056";

async function mapIdle(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as any).__map;
    return !!m && m.loaded() && m.areTilesLoaded();
  }, null, { timeout: 120_000 });
}

async function tapAt(page: Page, lon: number, lat: number) {
  const p = await page.evaluate(([lon, lat]) => (window as any).__map.project([lon, lat]), [lon, lat]);
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + p.x, box.y + p.y);
}

async function install(page: Page, url = APP) {
  await page.goto(url);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);
}

/** From the main screen: go to Mount Tabor and plan a route by two taps. */
async function tapRouteAtTabor(page: Page, center = [35.386, 32.6885]) {
  await page.evaluate((c) => (window as any).__map.jumpTo({ center: c, zoom: 14.3 }), center);
  await mapIdle(page);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await page.waitForTimeout(800);
  await tapAt(page, 35.3830, 32.6895);
  await tapAt(page, 35.3920, 32.6870);
  await expect(page.getByRole("heading", { name: "המסלול שתכננת" })).toBeVisible({ timeout: 90_000 });
}

/** Install, go to Mount Tabor and plan a route by two taps: the card is shown. */
async function planAtTabor(page: Page, url = APP, center?: number[]) {
  await install(page, url);
  await tapRouteAtTabor(page, center);
}

async function familySettings(page: Page) {
  await page.getByRole("button", { name: "עזרה" }).click();
  await page.getByRole("button", { name: "הגדרות למשפחה" }).click();
  await page.getByRole("button", { name: "כן, להמשיך" }).click();
}


const routeFeatures = (page: Page) =>
  page.evaluate(() => (window as any).__map.getSource("route").serialize().data.features.length);

test("the map in full screen from the regular screen", async ({ page }) => {
  await install(page);
  await page.getByRole("button", { name: "מסך מלא" }).click();
  for (const sel of [".main-buttons", ".legend-strip", ".zoom"]) await expect(page.locator(sel)).toBeHidden();
  await expect(page.getByRole("button", { name: "מסך מלא" })).toBeHidden();
  await expect(page.getByRole("button", { name: "חירום" })).toBeVisible();
  const bar = page.locator(".full-bar");
  await expect(bar.getByRole("button", { name: "איפה אני?" })).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/94-main-full.png" });
  await bar.getByRole("button", { name: "חזרה" }).click();
  for (const sel of [".main-buttons", ".legend-strip", ".zoom"]) await expect(page.locator(sel)).toBeVisible();
  await expect(page.locator(".full-bar")).toHaveCount(0);
});

test("full screen: only the map, a narrow bar, back to the card or the menu", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await planAtTabor(page);

  await page.getByRole("button", { name: "הצג במסך מלא" }).click();
  await expect(page.locator(".sheet")).toHaveCount(0);
  for (const sel of [".zoom", ".main-buttons", ".legend-strip"]) await expect(page.locator(sel)).toBeHidden();
  await expect(page.getByRole("button", { name: "חירום" })).toBeVisible();
  const bar = page.locator(".full-bar");
  for (const name of ["צא לדרך", "חזרה", "תפריט"]) await expect(bar.getByRole("button", { name })).toBeVisible();
  const vh = page.viewportSize()!.height;
  expect((await page.locator("#map").boundingBox())!.height).toBeGreaterThan(vh * 0.6);
  expect(await routeFeatures(page)).toBe(1);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "e2e/screenshots/90-full-map.png" });

  await bar.getByRole("button", { name: "חזרה" }).click();
  await expect(page.getByRole("heading", { name: "המסלול שתכננת" })).toBeVisible();
  await expect(page.locator(".full-bar")).toHaveCount(0);

  await page.getByRole("button", { name: "הצג במסך מלא" }).click();
  await page.locator(".full-bar").getByRole("button", { name: "תפריט" }).click();
  await expect(page.locator(".main-buttons")).toBeVisible();
  await expect(page.locator(".zoom")).toBeVisible();
  await expect(page.locator(".full-bar")).toHaveCount(0);
  expect(await routeFeatures(page)).toBe(1);

  // A link that cannot be planned: the old route must not look like Claude's.
  await page.evaluate((u) => { void (window as any).__openLink(u); }, "sabamap://open?p=32.68661,35.38995&p=32.30000,34.55000");
  await expect(page.getByText(/אין שביל או דרך במפה ליד הנקודה השנייה בקישור/)).toBeVisible({ timeout: 90_000 });
  expect(await routeFeatures(page)).toBe(0);

  // A route link ends full screen and shows its own card.
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.386, 32.6885], zoom: 14.3 }));
  await mapIdle(page);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await page.waitForTimeout(800);
  await tapAt(page, 35.3830, 32.6895);
  await tapAt(page, 35.3920, 32.6870);
  await page.getByRole("button", { name: "הצג במסך מלא" }).click({ timeout: 60_000 });
  await expect(page.locator(".full-bar")).toBeVisible();
  await page.evaluate((u) => { void (window as any).__openLink(u); }, L);
  await expect(page.getByRole("heading", { name: /^מסלול מ-Claude/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.locator(".full-bar")).toHaveCount(0);
});

test("navigation: a narrow bar at the bottom; \"כפתורים\" shows only zoom and where am I", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await planAtTabor(page);
  await page.getByRole("button", { name: "צא לדרך" }).click();
  const nav = page.locator(".nav-panel");
  await expect(nav).toBeVisible();
  const vh = page.viewportSize()!.height;
  expect((await nav.boundingBox())!.y).toBeGreaterThan(vh / 2);
  await expect(page.locator(".zoom")).toBeHidden();
  await expect(page.locator(".main-buttons")).toBeHidden();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "e2e/screenshots/91-nav-bottom.png" });

  await nav.getByRole("button", { name: "כפתורים" }).click();
  await expect(page.locator(".zoom")).toBeVisible();
  await expect(nav.getByRole("button", { name: "איפה אני?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "המסלולים שלי" })).toHaveCount(0);

  await nav.getByRole("button", { name: "סיים" }).click();
  for (const sel of [".main-buttons", ".zoom", ".legend-strip"]) await expect(page.locator(sel)).toBeVisible();
  await expect(page.locator(".nav-panel")).toHaveCount(0);
});

test("during navigation, a tap on the map opens no card, and a distance check left on ends", async ({ page }) => {
  test.setTimeout(6 * 60_000);
  await install(page);
  // A family point next to where Grandpa is (the map follows him there).
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.3900, 32.6870], zoom: 15.5 }));
  await mapIdle(page);
  await familySettings(page);
  await page.getByRole("button", { name: "הוסף נקודה בלחיצה על המפה" }).click();
  await page.waitForTimeout(800);
  await tapAt(page, 35.3912, 32.6878);
  await page.locator(".prompt-input").fill("הספסל");
  await page.getByRole("button", { name: "שמור את הנקודה" }).click();
  await expect(page.getByText('✓ הנקודה "הספסל" נשמרה')).toBeVisible();

  // A saved route, then "כמה רחוק?" left on, then "צא לדרך" from "המסלולים שלי".
  await tapRouteAtTabor(page);
  await page.getByRole("button", { name: "שמור במסלולים שלי" }).click();
  await expect(page.getByText("✓ נשמר")).toBeVisible();
  await page.locator(".sheet").getByRole("button", { name: "סגור" }).click();
  await page.getByRole("button", { name: "כמה רחוק?" }).click();
  await expect(page.locator(".howfar-banner")).toBeVisible();
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.locator(".route-card").first().getByRole("button", { name: "צא לדרך" }).click();
  const nav = page.locator(".nav-panel");
  await expect(nav).toBeVisible();
  expect.soft(await page.locator(".howfar-banner").count(), "the distance check ended").toBe(0);

  await page.waitForTimeout(1500); // the map follows Grandpa
  await mapIdle(page);
  await page.waitForFunction(() => (window as any).__map.queryRenderedFeatures({ layers: ["my-points"] }).length === 1, null, { timeout: 15_000 });
  const star = await page.evaluate(() => {
    const m = (window as any).__map;
    return m.project(m.queryRenderedFeatures({ layers: ["my-points"] })[0].geometry.coordinates);
  });
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + star.x, box.y + star.y);
  await page.waitForTimeout(1000);
  expect.soft(await page.locator(".sheet").count(), "a tap on a family point opens no card").toBe(0);
  await page.locator(".sheet .btn-close").click({ timeout: 1000 }).catch(() => undefined);

  await expect(nav.getByRole("button", { name: "סיים" })).toBeVisible();
});

test.describe("a small phone", () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test("full screen: the bar's three buttons fit in one row, one line each", async ({ page }) => {
    await install(page);
    await page.evaluate((u) => { void (window as any).__openLink(u); }, L);
    await expect(page.getByRole("heading", { name: /^מסלול מ-Claude/ })).toBeVisible({ timeout: 90_000 });
    await page.getByRole("button", { name: "הצג במסך מלא" }).click();
    const boxes = await page.locator(".full-bar .btn").evaluateAll((els) => els.map((e) => ({
      top: Math.round(e.getBoundingClientRect().top),
      label: e.querySelector(".label")!.getBoundingClientRect().height,
    })));
    await page.screenshot({ path: "e2e/screenshots/93-full-small.png" });
    console.log("FULLBAR", JSON.stringify(boxes));
    expect(boxes).toHaveLength(3);
    expect(new Set(boxes.map((b) => b.top)).size, "one row").toBe(1);
    for (const b of boxes) expect(b.label, "one line of text").toBeLessThan(36);
  });

  test("navigation bar with the alert and the buttons still leaves the map; zooming out stays", async ({ page }) => {
    test.setTimeout(5 * 60_000);
    await install(page, APP + "?debug=1");
    await page.evaluate((u) => { void (window as any).__openLink(u); }, L); // no taps on a small map
    await expect(page.getByRole("heading", { name: /^מסלול מ-Claude/ })).toBeVisible({ timeout: 90_000 });
    await page.getByRole("button", { name: "צא לדרך" }).click();
    const nav = page.locator(".nav-panel");
    await nav.getByRole("button", { name: "כפתורים" }).click();
    await nav.getByRole("button", { name: "הליכה מדומה" }).click();
    // Measured in the moment the off-route alert shows (the simulated detour is short).
    const m = await (await page.waitForFunction(() => {
      const a = document.querySelector(".nav-alert") as HTMLElement | null;
      if (!a || a.hidden) return null;
      const panel = document.querySelector(".nav-panel")!.getBoundingClientRect();
      const finish = [...document.querySelectorAll(".nav-panel button")].find((b) => b.textContent!.includes("סיים"))!.getBoundingClientRect();
      const dbg = document.querySelector(".debug-walk") as HTMLElement | null; // test-only button
      const dh = dbg ? dbg.getBoundingClientRect().height + 6 : 0;
      return { top: panel.top + dh, finishBottom: finish.bottom, vh: window.innerHeight };
    }, null, { timeout: 60_000, polling: 50 })).jsonValue() as { top: number; finishBottom: number; vh: number };
    await page.screenshot({ path: "e2e/screenshots/92-nav-small-alert.png" });
    console.log("SMALL", JSON.stringify(m));
    expect.soft(m.finishBottom, "\"סיים\" is on the screen").toBeLessThanOrEqual(m.vh);
    expect.soft(m.top, "the map keeps most of the screen").toBeGreaterThanOrEqual(m.vh * 0.45);

    // Zooming out during the walk is not undone at the next position.
    await page.getByRole("button", { name: "רחוק", exact: true }).click();
    await page.waitForTimeout(400);
    await page.getByRole("button", { name: "רחוק", exact: true }).click();
    await page.waitForTimeout(2500); // about ten simulated positions
    const zoom = await page.evaluate(() => (window as any).__map.getZoom());
    expect.soft(zoom, "zoom after two zoom-outs").toBeLessThan(14.5);
  });
});

test("late answers from the assistant: full screen ends; during navigation nothing changes", async ({ page }) => {
  test.setTimeout(6 * 60_000);
  const cors = {
    "access-control-allow-origin": "*", "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS", "content-type": "application/json",
  };
  let n = 0;
  const reply = (content: unknown[], stop: string) => ({
    id: `msg_${++n}`, type: "message", role: "assistant", model: "claude-opus-5-5",
    content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 20 },
  });
  // Each new request from Grandpa waits until the test lets it through.
  let release = () => {};
  let gate = new Promise<void>((r) => { release = r; });
  await page.route("https://api.anthropic.com/**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const last = req.postDataJSON().messages.at(-1);
    let msg;
    if (typeof last.content === "string") {
      await gate;
      gate = new Promise<void>((r) => { release = r; });
      msg = reply([{ type: "tool_use", id: `plan_${n}`, name: "plan_route",
        input: { waypoints: [{ lon: 35.3600, lat: 32.5510 }, { lon: 35.3559, lat: 32.5496 }], out_and_back: false } }], "tool_use");
    } else if (last.content[0].tool_use_id.startsWith("plan_")) {
      const id = JSON.parse(last.content[0].content).route_id;
      msg = reply([{ type: "tool_use", id: `show_${n}`, name: "show_route",
        input: { route_id: id, title: "מסלול מהעוזר", explanation: "אל המעיין." } }], "tool_use");
    } else {
      msg = reply([{ type: "text", text: "הנה." }], "end_turn");
    }
    return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(msg) });
  });
  const ask = async () => {
    await page.getByRole("button", { name: "המסלולים שלי" }).click();
    await page.getByRole("button", { name: "בקש מסלול במילים" }).click();
    await page.locator("#assistant-input").fill("מסלול אל עין חרוד");
    await page.getByRole("button", { name: "שלח" }).click();
    await page.getByRole("dialog", { name: "בקשת מסלול במילים" }).getByRole("button", { name: "סגור" }).click();
  };

  await install(page);
  await familySettings(page);
  await page.locator("#api-key").fill("sk-ant-test-not-a-real-key");
  await page.getByRole("button", { name: "שמור מפתח" }).click();
  await page.getByRole("dialog", { name: "הגדרות למשפחה" }).getByRole("button", { name: "סגור" }).click();
  await page.getByRole("dialog", { name: "עזרה" }).getByRole("button", { name: "סגור" }).click();

  // 1. The answer comes while another route is in full screen.
  await ask();
  await tapRouteAtTabor(page);
  await page.getByRole("button", { name: "הצג במסך מלא" }).click();
  await expect(page.locator(".full-bar")).toBeVisible();
  release();
  await expect(page.getByRole("heading", { name: "מסלול מהעוזר" })).toBeVisible({ timeout: 60_000 });
  expect.soft(await page.locator(".full-bar").count(), "the old full-screen bar is gone").toBe(0);
  await page.locator(".sheet").getByRole("button", { name: "סגור" }).click();
  await expect.soft(page.locator(".main-buttons"), "the regular screen is back").toBeVisible({ timeout: 3000 });

  // 2. The answer comes during navigation.
  await page.locator(".full-bar").getByRole("button", { name: "תפריט" }).click({ timeout: 1000 }).catch(() => undefined);
  await ask();
  await tapRouteAtTabor(page);
  await page.getByRole("button", { name: "צא לדרך" }).click();
  const nav = page.locator(".nav-panel");
  await expect(nav).toBeVisible();
  release();
  await expect(page.getByText(/באמצע ניווט/)).toBeVisible({ timeout: 60_000 });
  expect.soft(await page.locator(".sheet").count(), "no route card during navigation").toBe(0);
  await expect(nav.getByRole("button", { name: "סיים" })).toBeVisible();
});
