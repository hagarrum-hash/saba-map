// Trail styling check without tippecanoe: the same trails.geojson the
// pipeline produces, drawn through the same layer builders (mapStyle.ts) as a
// GeoJSON source. Test-only: the app itself reads trails from PMTiles.
//
// Needs TRAILS_GEOJSON=path/to/trails.geojson (output of pipeline/trails.py).
import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";

const DEV = "http://localhost:5173/saba-map/";
const SRC = process.env.TRAILS_GEOJSON ?? "";

async function mapIdle(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as any).__map;
    return !!m && m.loaded() && m.areTilesLoaded();
  }, null, { timeout: 120_000 });
}

test("marked trails: colours, names on the lines, Israel Trail, trail card", async ({ page }) => {
  test.skip(!SRC || !existsSync(SRC), "set TRAILS_GEOJSON");
  // Jezreel Valley only, to keep the page light.
  const features = readFileSync(SRC, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
    .filter((f) => f.geometry.coordinates.some(([x, y]: number[]) => x > 35.2 && x < 35.5 && y > 32.55 && y < 32.75));

  await page.goto(DEV);
  await page.getByRole("button", { name: "הבנתי" }).click();
  await page.getByRole("button", { name: /הורד את המפה/ }).click();
  await page.getByRole("button", { name: "פתח את המפה" }).click({ timeout: 150_000 });
  await mapIdle(page);

  await page.evaluate(async (fc) => {
    const style = await import(/* @vite-ignore */ "/saba-map/src/mapStyle.ts");
    const m = (window as any).__map;
    m.addSource("trails", { type: "geojson", data: fc });
    const before = m.getStyle().layers.find((l: any) => l.id === "measure-line")?.id;
    for (const l of style.trailLineLayers("trails")) m.addLayer(l, before);
    m.addLayer(style.trailLabelLayer("trails"));
  }, { type: "FeatureCollection", features });

  // Mount Tabor: several marked trails and the Israel Trail.
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.392, 32.688], zoom: 14.5 }));
  await mapIdle(page);
  await page.screenshot({ path: "e2e/screenshots/20-trails-tabor.png" });
  await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.36, 32.62], zoom: 13 }));
  await mapIdle(page);
  await page.screenshot({ path: "e2e/screenshots/21-trails-moreh.png" });

  // Points of interest, through the same layer builder (needs POIS_GEOJSON).
  const poisSrc = process.env.POIS_GEOJSON ?? "";
  if (poisSrc && existsSync(poisSrc)) {
    const pois = readFileSync(poisSrc, "utf-8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
      .filter((f) => { const [x, y] = f.geometry.coordinates; return x > 35.2 && x < 35.5 && y > 32.55 && y < 32.75; });
    await page.evaluate(async (fc) => {
      const style = await import(/* @vite-ignore */ "/saba-map/src/mapStyle.ts");
      const m = (window as any).__map;
      m.addSource("pois-test", { type: "geojson", data: fc });
      for (const l of style.poiLayers("pois-test")) {
        delete l["source-layer"];
        m.addLayer(l);
      }
    }, { type: "FeatureCollection", features: pois });
    await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.392, 32.688], zoom: 15.5 }));
    await mapIdle(page);
    const n = await page.evaluate(() => (window as any).__map.queryRenderedFeatures({ layers: ["pois"] }).length);
    expect(n).toBeGreaterThan(0);
    await page.screenshot({ path: "e2e/screenshots/23-pois-tabor.png" });
    await page.evaluate(() => (window as any).__map.jumpTo({ center: [35.36, 32.62], zoom: 13 }));
    await mapIdle(page);
  }

  // Colour names are written along the lines.
  const labels = await page.evaluate(() =>
    (window as any).__map.queryRenderedFeatures({ layers: ["trail-labels"] }).length);
  expect(labels).toBeGreaterThan(0);

  // Tap on a trail: the trail card with its full length.
  const pt = await page.evaluate(() => {
    const m = (window as any).__map;
    const c = m.getContainer();
    // A point of a single-colour trail, well inside the map and away from the zoom buttons.
    for (const f of m.queryRenderedFeatures({ layers: ["trail-lane-1"] })) {
      if (f.geometry.type !== "LineString" || f.properties.lanes !== 1) continue;
      for (const xy of f.geometry.coordinates) {
        const p = m.project(xy);
        if (p.x > 160 && p.x < c.clientWidth - 40 && p.y > 120 && p.y < c.clientHeight - 60) return { x: p.x, y: p.y };
      }
    }
    throw new Error("no trail point on screen");
  });
  const box = (await page.locator("#map").boundingBox())!;
  await page.mouse.click(box.x + pt.x, box.y + pt.y);
  await expect(page.getByText(/אורך השביל כולו: [\d.]+ (ק״מ|מטר)|איזה שביל\?/)).toBeVisible();
  await page.screenshot({ path: "e2e/screenshots/22-trail-card.png" });
});
