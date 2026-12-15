// Editing a planned route by pressing, holding and dragging its line.
import { expect, test, type Page } from "@playwright/test";

const APP = "http://localhost:4173/saba-map/";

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

async function planAtTabor(page: Page) {
  await page.goto(APP);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.386, 32.6885], zoom: 14.3 }));
  await mapIdle(page);
  await page.getByRole("button", { name: "המסלולים שלי" }).click();
  await page.getByRole("button", { name: "תכנן מסלול חדש" }).click();
  await page.waitForTimeout(800);
  await tapAt(page, 35.3830, 32.6895);
  await tapAt(page, 35.3920, 32.6870);
  await expect(page.getByRole("heading", { name: "המסלול שתכננת" })).toBeVisible({ timeout: 90_000 });
}

/** A point of the drawn route near its middle, on the map itself (not under
 *  a button or the card), in map coordinates. */
const routeMiddle = (page: Page) => page.evaluate(() => {
  const m = (window as any).__map;
  const c = m.getSource("route").serialize().data.features[0].geometry.coordinates;
  const box = m.getCanvas().getBoundingClientRect();
  const mid = Math.floor(c.length / 2);
  for (let k = 0; k < c.length; k++) {
    const i = mid + (k % 2 ? 1 : -1) * Math.ceil(k / 2);
    if (i < 0 || i >= c.length) continue;
    const p = m.project(c[i]);
    if (p.y < 90) continue; // room to drag upwards
    const el = document.elementFromPoint(box.x + p.x, box.y + p.y);
    if (el === m.getCanvas()) return { x: p.x as number, y: p.y as number };
  }
  throw new Error("no free point on the route");
});

test("press, hold and drag the route line; undo; a quick pan changes nothing", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await planAtTabor(page);
  // With a card open, the map's "מסך מלא" is hidden: the card has its own.
  await expect(page.locator(".btn-fullmap")).toBeHidden();
  const length = page.locator(".sheet").getByText(/^אורך: /);
  const before = (await length.textContent())!;
  await page.waitForTimeout(1500); // the card's fit animation
  const box = (await page.locator("#map").boundingBox())!;

  // A quick drag that starts on the line only moves the map.
  let p = await routeMiddle(page);
  await page.mouse.move(box.x + p.x, box.y + p.y);
  await page.mouse.down();
  await page.mouse.move(box.x + p.x + 60, box.y + p.y - 40, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(1000);
  await expect(length).toHaveText(before);
  await expect(page.getByRole("button", { name: "בטל שינוי" })).toHaveCount(0);

  // The card says how to change the route.
  await expect.soft(page.getByText("לשינוי המסלול: לחיצה ארוכה על הקו הצהוב, ואז גרירה.")).toBeVisible();

  // Press and hold, then let go without moving: nothing changes.
  p = await routeMiddle(page);
  await page.mouse.move(box.x + p.x, box.y + p.y);
  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.mouse.up();
  await page.waitForTimeout(1500);
  await expect.soft(page.getByRole("button", { name: "בטל שינוי" }), "hold and let go in place").toHaveCount(0, { timeout: 1000 });

  // A second finger while the line is lifted (a slow pinch): nothing changes.
  p = await routeMiddle(page);
  await page.evaluate(async ({ x, y }) => {
    const c = (window as any).__map.getCanvasContainer() as HTMLElement;
    const r = c.getBoundingClientRect();
    const ev = (type: string, id: number, dx: number, dy: number, primary: boolean) => new PointerEvent(type,
      { pointerId: id, isPrimary: primary, pointerType: "touch", clientX: r.left + x + dx, clientY: r.top + y + dy, bubbles: true });
    c.dispatchEvent(ev("pointerdown", 11, 0, 0, true));
    await new Promise((res) => setTimeout(res, 800));
    c.dispatchEvent(ev("pointerdown", 12, 60, 40, false));
    window.dispatchEvent(ev("pointermove", 12, 90, 70, false));
    window.dispatchEvent(ev("pointermove", 11, -40, -40, true));
    window.dispatchEvent(ev("pointerup", 11, -40, -40, true));
    window.dispatchEvent(ev("pointerup", 12, 90, 70, false));
  }, p);
  await page.waitForTimeout(1500);
  await expect.soft(page.getByRole("button", { name: "בטל שינוי" }), "a slow pinch").toHaveCount(0, { timeout: 1000 });

  // The right mouse button never drags the route.
  p = await routeMiddle(page);
  await page.mouse.move(box.x + p.x, box.y + p.y);
  await page.mouse.down({ button: "right" });
  await page.waitForTimeout(800);
  await page.mouse.move(box.x + p.x + 70, box.y + p.y - 60, { steps: 8 });
  await page.mouse.up({ button: "right" });
  await page.waitForTimeout(1500);
  await expect.soft(page.getByRole("button", { name: "בטל שינוי" }), "right button").toHaveCount(0, { timeout: 1000 });
  // Back to the first route if any of these changed it, so the drag below is tested on its own.
  if (await page.getByRole("button", { name: "בטל שינוי" }).count()) {
    while (await page.getByRole("button", { name: "בטל שינוי" }).count()) await page.getByRole("button", { name: "בטל שינוי" }).click();
  }
  await expect(length).toHaveText(before);

  // Press and hold with a trembling finger, then drag: the line lifts (with a
  // message) and the route goes through the new place.
  p = await routeMiddle(page);
  await page.mouse.move(box.x + p.x, box.y + p.y);
  await page.mouse.down();
  await page.mouse.move(box.x + p.x + 5, box.y + p.y + 2, { steps: 3 });
  await page.waitForTimeout(800);
  await expect.soft(page.getByText("גררו את הקו למקום החדש, ושחררו.")).toBeVisible({ timeout: 1000 });
  await page.mouse.move(box.x + p.x + 70, box.y + p.y - 60, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "בטל שינוי" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("המסלול שונה בגרירה.")).toBeVisible();
  await expect(length).not.toHaveText(before);
  await page.screenshot({ path: "e2e/screenshots/95-dragged.png" });
  expect(await page.locator(".sheet").count()).toBe(1); // no trail card from the release

  // Undo: the first route again.
  await page.getByRole("button", { name: "בטל שינוי" }).click();
  await expect(length).toHaveText(before);
  await expect(page.getByRole("button", { name: "בטל שינוי" })).toHaveCount(0);
});

test("dragging a Claude out-and-back route keeps every stop", async ({ page }) => {
  test.setTimeout(5 * 60_000);
  await page.goto(APP);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);
  // Start, a stop 1.2 km north (עין דבורה), an end; there and back.
  await page.evaluate((u) => { void (window as any).__openLink(u); },
    "sabamap://open?p=32.6895,35.3830&p=32.70000,35.38056&p=32.6870,35.3920&back=1");
  await expect(page.getByRole("heading", { name: /^מסלול מ-Claude/ })).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(1500);
  const stopDist = () => page.evaluate(() => {
    const c = (window as any).__map.getSource("route").serialize().data.features[0].geometry.coordinates as number[][];
    return Math.min(...c.map(([x, y]) => Math.hypot((x - 35.38056) * 93_800, (y - 32.70000) * 111_000)));
  });
  const before = await stopDist();
  // Grab the line near the start (a fifth of the way out).
  const p = await page.evaluate(() => {
    const m = (window as any).__map;
    const c = m.getSource("route").serialize().data.features[0].geometry.coordinates;
    const box = m.getCanvas().getBoundingClientRect();
    for (let i = Math.floor(c.length / 10); i < c.length / 2; i++) {
      const q = m.project(c[i]);
      if (q.y > 90 && document.elementFromPoint(box.x + q.x, box.y + q.y) === m.getCanvas()) return { x: q.x, y: q.y };
    }
    throw new Error("no free point");
  });
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.move(box.x + p.x, box.y + p.y);
  await page.mouse.down();
  await page.waitForTimeout(800);
  await page.mouse.move(box.x + p.x - 40, box.y + p.y - 50, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole("button", { name: "בטל שינוי" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: /ובחזרה/ })).toBeVisible();
  expect(await stopDist()).toBeLessThanOrEqual(before + 5);
});
