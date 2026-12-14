# Claude Route Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Grandpa asks his own Claude app for a walk. Claude answers with a link, and the link opens "מפה". The app plans the route on its own trail network and shows the normal route card.

**Architecture:**
- Claude writes an ASCII https link to `open.html` with `lat,lon` points copied from a place list.
- The page's button hands `sabamap://open?…` to Android. The app parses it with a pure module (`src/planLink.ts`), names the points from its own place index, routes them with the existing `Router`, and shows the result with `showPlanned`.
- A family-settings field holds the address of Grandpa's Claude project. A new button opens it.
- A script writes the one-time setup folder for Grandpa's Claude project: the place list as CSV, the instructions, and a Hebrew README.

**Tech Stack:** TypeScript 7 + Vite 8 (no framework), MapLibre 6, Capacitor 9 with `@capacitor/app` (already added in the spike), Vitest, Playwright (Pixel 7 emulation), Node 26 type stripping for scripts.

**Spec:** `docs/superpowers/specs/2026-12-14-claude-route-link-design.md`

## Global Constraints

- All UI text is Hebrew, right to left, in the app's existing big-button style (`button()`, `h()`, `toast()` from `src/ui/dom.ts`).
- Every distance shown says "לאורך המסלול" (along the route, as the card already does) or "בקו אווירי" (as the crow flies).
- No server, no analytics, no accounts, no API key. The app loads nothing new from the network. `open.html` is self-contained: no outside fonts, scripts or images.
- No personal details in the repo. The Claude project address lives only in the phone's settings (localStorage), like the emergency contact.
- Claude never supplies a route line. Only points (1–8, `lat,lon`, 5 decimals) plus `back` and `km`. The router draws the line.
- A link never replaces or interrupts a running navigation.
- Link format, exactly: `https://hagarrum-hash.github.io/saba-map/open.html?p=LAT,LON&p=LAT,LON[&back=1][&km=N]`. The app receives the same query as `sabamap://open?…`.
- Israel bounds for accepting a point: lon 34.2–35.95, lat 29.45–33.35.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **The same link arrives twice.** On a cold start both `getLaunchUrl` and `appUrlOpen` can report it, and Grandpa may also tap twice. It should be handled once: one card, not two flickering. Covered by the `createDeduper` unit tests (Task 1).
2. **Claude swaps the numbers** and writes `lon,lat`. Grandpa should still get the route: swap when the pair only makes sense swapped. Covered by the `swapped pair` unit test (Task 1).
3. **Claude's markdown leaves punctuation on the link**: `…&km=6.`, `…&back=1)`, or a trailing `**`. It should still parse. Covered by the `trailing punctuation` unit test (Task 1).
4. **The link arrives while another screen is open** ("המסלולים שלי", help, search). The card should be visible on the map, not hidden behind the screen. Covered by the e2e step "screen open" (Task 2).
5. **A point is far from any path** (made-up or sea coordinates). There should be a clear message naming which point, and the map should move there, with no crash or blank card. Covered by the e2e test "far point" (Task 2).

---

### Task 1: Parse and describe a route link (pure)

**Files:**
- Create: `src/planLink.ts`
- Test: `src/planLink.test.ts`

**Interfaces:**
- Consumes: `LonLat` and `formatDistance(m)` from `src/geo.ts`; `Place` (`[name, kind, lon, lat, other]`) and `normalize` from `src/placesSearch.ts`; `airDistanceM` from `src/geo.ts`.
- Produces:
  - `interface PlanLink { points: LonLat[]; back: boolean; km: number | null }`. `points` are `[lon, lat]` with 1–8 entries.
  - `parsePlanLink(url: string): PlanLink | null`.
  - `nameAt(p: LonLat, places: Place[], maxM?: number /* 300 */): string | null`.
  - `linkTitle(names: string[], back: boolean): string`.
  - `linkExplanation(names: string[], lengthM: number, km: number | null): string`.
  - `createDeduper(windowMs?: number /* 5000 */): (url: string, nowMs: number) => boolean`. It returns true when the URL should be handled.

- [ ] **Step 1: Write the failing tests** in `src/planLink.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createDeduper, linkExplanation, linkTitle, nameAt, parsePlanLink } from "./planLink";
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

describe("createDeduper", () => {
  it("the same link within 5 s is handled once; later or another link again", () => {
    const ok = createDeduper();
    expect(ok("a", 0)).toBe(true);
    expect(ok("a", 3000)).toBe(false);
    expect(ok("b", 3000)).toBe(true);
    expect(ok("a", 9000)).toBe(true);
  });
});
```

- [ ] **Step 2: Run them and check that they fail**

Run: `npx vitest run src/planLink.test.ts`
Expected: FAIL. The failure is that `./planLink` cannot be resolved.

- [ ] **Step 3: Implement `src/planLink.ts`**
  - Parse with `new URL(url)`: require `protocol === "sabamap:"` and `host === "open"`.
  - Before parsing, strip trailing characters other than digits from each `p`, `back` and `km` value, and strip characters after the query that are not part of it, such as `*`, `)`, `.` and `]`.
  - Swap a pair when it is outside the bounds as `lat,lon` but inside them as `lon,lat`.
  - Accept `km` only in 0.5–40, otherwise `null`.
  - A missing name in `linkTitle`/`linkExplanation` is passed in as `"נקודה במפה"` by the caller.
  - The loop title applies when there are more than 2 names and the first name equals the last.
  - The warning is shown when `lengthM > km * 1000 * 1.05`, with `formatDistance(lengthM)`.
  - The deduper keeps the last URL and its time.

- [ ] **Step 4: Run the tests and check that they pass**

Run: `npx vitest run src/planLink.test.ts`. Expected: PASS.
Then run `npm test`. Expected: all pass, 62 + the new ones.

- [ ] **Step 5: Commit**

```bash
git add src/planLink.ts src/planLink.test.ts
git commit -m "Route links: parse a link from Claude and describe its stops"
```

---

### Task 2: The app opens a route from a link

**Files:**
- Modify: `src/linkOpen.ts`. The whole file is replaced: the spike's "הבדיקה הצליחה" toast goes.
- Modify: `src/main.ts:52`. The call becomes `listenForLinks(ms!)`.
- Modify: `src/ui/searchUi.ts:13`. Export `loadPlaces`.
- Test: `e2e/link.spec.ts` (new)

**Interfaces:**
- Consumes: Task 1's `parsePlanLink`, `nameAt`, `linkTitle`, `linkExplanation` and `createDeduper`. Also:
  - `loadPlaces(ms: MapScreen): Promise<Place[]>` (now exported from `src/ui/searchUi.ts`);
  - `listPoints()` from `src/points.ts`;
  - `showPlanned(ms, coords, lengthM, byClass, snapM, { title, explanation, outAndBack })` and `planRouteScreen(ms, { end, name })` from `src/ui/planUi.ts`;
  - `isNavigating()` from `src/ui/routesUi.ts`;
  - `ms.router.route(points): Promise<RouteResult>`, where a failure is `{ ok: false, reason: "far" | "no-connection", index }`;
  - `ms.locator.start()` and `ms.locator.onFix(l): () => void`.
- Produces:
  - `handleLink(ms: MapScreen, url: string): Promise<void>`;
  - `listenForLinks(ms: MapScreen): Promise<void>`;
  - `window.__openLink(url: string)`, a test hook that is always set, like `window.__map`.

- [ ] **Step 1: Write the failing e2e tests** in `e2e/link.spec.ts`. Copy `mapIdle` and the install steps from `e2e/plan.spec.ts`: "הבנתי", "הורד את המפה", "פתח את המפה". Use `const L = "sabamap://open?p=32.68661,35.38995&p=32.70000,35.38056"`, which goes from חניית הר תבור to עין דבורה.

  - **Test 1: `a link from Claude shows the route; never during navigation`**
    1. Open "המסלולים שלי" (screen open). Call `__openLink(L + "&back=1&km=0.5")` and check:
       - the heading `/^מסלול מ-Claude: אל עין דבורה ובחזרה/` is visible within 90 s;
       - the text `/דרך: חניית הר תבור ← עין דבורה/` is visible;
       - the text `/יותר מ-0.5 ק״מ שביקשת/` is visible;
       - `getByRole("button", { name: "הלוך וחזור באותה דרך" })` has count 0;
       - `.screen` has count 0.
    2. Click "צא לדרך", then call `__openLink(L)` and check:
       - the text `/לא יוחלף באמצע ניווט/` is visible;
       - `.nav-panel` is still visible.
    3. Click "סיים". Save the screenshot `e2e/screenshots/70-link-route.png` after step 1.
  - **Test 2: `a bad link and a far point are explained`**
    - `__openLink("sabamap://open?p=abc")` shows `/הקישור לא תקין/`.
    - `__openLink("sabamap://open?p=32.68661,35.38995&p=32.30000,34.55000")` (the sea) shows `/רחוקה מכל שביל או דרך במפה/`, and the map center moves within about 2 km of `[34.55, 32.30]`.
  - **Test 3: `one point and no position: Grandpa taps the start`**
    - Call `context.clearPermissions()` before `goto`, then `__openLink("sabamap://open?p=32.70000,35.38056")`.
    - Within 20 s, `/מסלול אל עין דבורה: לחצו על המקום שממנו יוצאים/` is visible.

- [ ] **Step 2: Run them and check that they fail**

Run: `npx vite build && npx playwright test e2e/link.spec.ts`
Expected: FAIL. `__openLink` is not a function.

- [ ] **Step 3: Implement `handleLink`** in `src/linkOpen.ts`, in this order:
  1. Run the deduper.
  2. Parse. On `null`, show `toast("הקישור לא תקין. בקשו מ-Claude קישור חדש.", 9000, "toast-warn")`.
  3. If `isNavigating()`, show `toast("הגיע מסלול חדש מ-Claude. הוא לא יוחלף באמצע ניווט. פתחו את הקישור שוב אחרי הסיום.", 12000, "toast-warn")` and stop.
  4. Remove open screens with `document.querySelectorAll(".screen").forEach((el) => el.remove())`, as `main.ts` does.
  5. Without `ms.router`, call `planRouteScreen(ms)` (it offers the network download) and stop.
  6. Name the points from `listPoints()` (as `my_point` Places) plus `loadPlaces(ms)`. A point with no name is called `"נקודה במפה"`.
  7. With one point:
     - call `ms.locator.start()` and wait up to 10 s for a fix (`onFix`, or `ms.locator.fix` if it is already there);
     - with no fix, ease the map to the point and call `planRouteScreen(ms, { end, name })`, then stop;
     - otherwise prepend the fix and the name `"המקום שלך"`.
  8. Show `toast("מחשב את המסלול מ-Claude...", 3000)`, then `await ms.router.route(points)`.
  9. On failure:
     - ease the map to `points[index]` at zoom ≥ 13;
     - for `far`, show `` `${names[index]} רחוקה מכל שביל או דרך במפה. בקשו מ-Claude מקום אחר.` ``;
     - for `no-connection`, show `` `אין דרך בשבילים שבמפה בין ${names[index - 1]} ל${names[index]}. בקשו מ-Claude מקום אחר.` ``;
     - both use `toast(…, 12000, "toast-warn")`.
  10. On success with `back`:
      - append the reverse without its first point;
      - double `lengthM` and `byClass`, as `src/assistant/agent.ts:190-194` does;
      - call `showPlanned(ms, coords, lengthM, byClass, r.snapM, { title: linkTitle(names, back), explanation: linkExplanation(names, lengthM, km), outAndBack: back })`.

  Then the wiring:
  - `listenForLinks(ms)` sets `window.__openLink = (u) => handleLink(ms, u)`.
  - Only when native, it also registers `appUrlOpen` and handles `getLaunchUrl()`.
  - In `main.ts`, call it as `listenForLinks(ms!)`.

- [ ] **Step 4: Run the tests and check that they pass**

Run: `npx tsc --noEmit && npm test && npx vite build && npx playwright test e2e/link.spec.ts e2e/plan.spec.ts`
Expected: all pass. Look at `e2e/screenshots/70-link-route.png`: the card must not cover the route.

- [ ] **Step 5: Commit**

```bash
git add src/linkOpen.ts src/main.ts src/ui/searchUi.ts e2e/link.spec.ts e2e/screenshots/70-link-route.png
git commit -m "Route links: the app plans and shows a route from Claude's link"
```

---

### Task 3: `open.html` for Grandpa, not for testing

**Files:**
- Modify: `public/open.html`

**Interfaces:**
- Consumes: the link format from Global Constraints.
- Produces: the same `intent://open<query>#Intent;scheme=sabamap;package=io.github.hagarrumhash.sabamap;S.browser_fallback_url=…;end` button as the spike (`#go`).

- [ ] **Step 1: Edit the page**
  - Remove the family test block: `.small`, `#params`, `#direct` and `#ua`.
  - Keep the title, the button `#go` "פתח במפה", the yellow help box, and the `noapp=1` message.
  - Add `#what` text built from the query:
    - "מסלול עם N נקודות", plus ", הלוך וחזור" when `back=1`;
    - with no `p`: "בקישור הזה אין מסלול. בקשו מ-Claude קישור חדש." In that case hide `#go`.
  - Update the comment at the top: no longer a test.

- [ ] **Step 2: Check it in a phone-sized browser**

Run: `npx vite build`. Then take Pixel 7 screenshots with Playwright of:
- `dist/open.html?p=32.68661,35.38995&p=32.7,35.38056&back=1`
- `dist/open.html`
- `dist/open.html?noapp=1`

Expected:
- the first shows "מסלול עם 2 נקודות, הלוך וחזור" and the button, and its href starts with `intent://open?p=32.68661`;
- the second hides the button;
- the third shows the not-installed text.

- [ ] **Step 3: Commit**

```bash
git add public/open.html
git commit -m "open.html: the page Grandpa sees between Claude and the map"
```

---

### Task 4: "בקש מסלול מ-Claude" and the project address in family settings

**Files:**
- Modify: `src/settings.ts`. Add `claudeProjectUrl: string`, default `""`.
- Modify: `src/ui/screens.ts:211-237`.
  - Add an input `#claude-project` (`type: "url"`, `dir: "ltr"`) with the label "הכתובת של הפרויקט ב-Claude של סבא".
  - Add a note: "פותחים את הפרויקט ב-claude.ai ומעתיקים את הכתובת מהדפדפן. נשמר רק בטלפון הזה."
  - Save it with the others.
- Modify: `src/ui/routesUi.ts:41-46`. Add the button after "חפש מקום".
- Test: `e2e/link.spec.ts`. Add test 4.

**Interfaces:**
- Consumes: `loadSettings()` / `saveSettings()`; the pattern of `bigLink` in `src/ui/emergency.ts:19` (an `<a class="btn …">` with `svg(icon)` and `.label`).
- Produces: the setting `claudeProjectUrl`.

- [ ] **Step 1: Write the failing e2e test** `the Claude button appears only with a project address`
  1. In "המסלולים שלי", the link "בקש מסלול מ-Claude" has count 0.
  2. In family settings:
     - fill `#claude-project` with `http://example.com` and click "שמור". The text `/צריכה להתחיל ב-https:\/\/claude.ai\//` is visible, and the value is not saved.
     - fill it with `https://claude.ai/project/test-123` and click "שמור". "✓ נשמר" is visible.
  3. In "המסלולים שלי", `getByRole("link", { name: "בקש מסלול מ-Claude" })` has `href` `https://claude.ai/project/test-123` and `target` `_blank`.
  4. The note `/נפתח Claude/` is visible.

- [ ] **Step 2: Run it and check that it fails**

Run: `npx vite build && npx playwright test e2e/link.spec.ts -g "Claude button"`
Expected: FAIL. `#claude-project` is not found.

- [ ] **Step 3: Implement**
  - **Validation:** an empty value is allowed (it hides the button). Otherwise the value must start with `https://claude.ai/`. When it doesn't, show "הכתובת צריכה להתחיל ב-https://claude.ai/" in the `saved` line and save nothing.
  - **The button:** an `<a class="btn btn-primary" href=… target="_blank" rel="noopener">` with `ICONS.sms` and the label "בקש מסלול מ-Claude". On Android, the WebView hands an external https address to the system.
  - **The note below the button**, exact copy: "נפתח Claude. כותבים מה רוצים, ולוחצים על הקישור שבתשובה. צריך אינטרנט. אם נפתח דפדפן: פותחים את אפליקציית Claude ובוחרים בפרויקט 'מסלולים במפה'."

- [ ] **Step 4: Run the tests and check that they pass**

Run: `npx tsc --noEmit && npm test && npx vite build && npx playwright test e2e/link.spec.ts e2e/app.spec.ts`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add src/settings.ts src/ui/screens.ts src/ui/routesUi.ts e2e/link.spec.ts
git commit -m "Routes: ask Claude for a route (the project address is kept on the phone)"
```

---

### Task 5: The setup folder for Grandpa's Claude project

**Files:**
- Create: `src/placesCsv.ts` and `src/placesCsv.test.ts`.
- Create: `docs/claude-project/instructions.txt`, the project instructions in Hebrew.
- Create: `docs/claude-project/README.txt`, the family's steps in Hebrew.
- Create: `scripts/claude-project.ts`.

**Interfaces:**
- Consumes: `Place` and `KIND_HE` from `src/placesSearch.ts`.
- Produces:
  - `placesCsv(places: Place[]): string`;
  - `KEEP_KINDS: ReadonlySet<string>`;
  - the command `node scripts/claude-project.ts [--data public/data] --out "<folder>"`, which writes `places.csv`, `instructions.txt` and `README.txt` into the folder.

- [ ] **Step 1: Write the failing tests** in `src/placesCsv.test.ts`:

```ts
import { expect, it } from "vitest";
import { placesCsv } from "./placesCsv";

it("keeps walk places with a Hebrew name, as name,kind,lat,lon,other_name", () => {
  const csv = placesCsv([
    ["עין דבורה", "spring", 35.380561, 32.7, "Ein Devora"],
    ["7up", "attraction", 34.47, 31.51, ""],          // shop: dropped
    ["Ein X", "spring", 35.1, 32.1, ""],               // no Hebrew name: dropped
    ["חניון \"הר\", צפון", "parking", 35.39, 32.68, ""], // quotes and comma
  ]);
  expect(csv.split("\n")).toEqual([
    "name,kind,lat,lon,other_name",
    "עין דבורה,מעיין,32.70000,35.38056,Ein Devora",
    "\"חניון \"\"הר\"\", צפון\",חניה,32.68000,35.39000,",
  ]);
});
```

- [ ] **Step 2: Run it and check that it fails**

Run: `npx vitest run src/placesCsv.test.ts`
Expected: FAIL, because the module is missing.

- [ ] **Step 3: Implement**
  - **`placesCsv`:**
    - `KEEP_KINDS` = parking, spring, viewpoint, peak, reserve, ruins, waterfall, cave, stream, water, drinking_water, camp, landform, village, town, locality;
    - Hebrew-name test `/[א-ת]/`;
    - kind as `KIND_HE`;
    - lat and lon with `toFixed(5)`;
    - RFC 4180 quoting only when a field has a comma, a quote or a newline.
  - **The script:**
    - read `<data>/places-index.json`;
    - write the CSV;
    - copy the two texts from `docs/claude-project/`;
    - print the row count.
  - **`instructions.txt`** must contain, in plain Hebrew, every rule under "What the instructions tell Claude" in the spec, and also:
    - the exact link template and one full worked example (חניית הר תבור → עין דבורה ובחזרה, עד 5 ק״מ);
    - "always search the file `places.csv` and copy lat and lon exactly";
    - "never more than 8 points";
    - "answer in at most four short lines and then the link, alone on its own line";
    - an empty section at the end, "דברים שחשוב ש-Claude ידע על סבא (המשפחה ממלאת)".
  - **`README.txt`** gives the steps in order:
    1. sign in at claude.ai with Grandpa's account, on a computer;
    2. Projects → new project "מסלולים במפה";
    3. paste `instructions.txt` into the project instructions, and fill in the family section;
    4. upload `places.csv` to the project files;
    5. copy the project address from the address bar;
    6. in the app: עזרה ← הגדרות למשפחה ← paste it in "הכתובת של הפרויקט ב-Claude של סבא" ← שמור;
    7. on Grandpa's phone: "המסלולים שלי" ← "בקש מסלול מ-Claude" ← write "מחניית הר תבור לעין דבורה ובחזרה" ← tap the link ← "פתח במפה". You should see a route card.

- [ ] **Step 4: Run the tests and the script**

Run: `npx vitest run src/placesCsv.test.ts`. Expected: PASS.
Then run `node scripts/claude-project.ts --out "../הגדרת Claude לסבא"`. Expected: about 12,200 rows printed, and three files in the folder.

Check the worked example in `instructions.txt`: paste its link (with `sabamap://open` in place of the https prefix) into a one-off `node -e` that calls `parsePlanLink` through `--experimental-strip-types`. Expected: 2 points with `back: true`.

- [ ] **Step 5: Commit** (the Desktop folder is outside the repo)

```bash
git add src/placesCsv.ts src/placesCsv.test.ts scripts/claude-project.ts docs/claude-project/
git commit -m "Claude project kit: place list, instructions and family steps"
```

---

### Task 6: Docs, publish, verify

**Files:**
- Modify: `DECISIONS.md`. Replace the spike section with the final decisions:
  - the link format;
  - the dedupe and the swapped-pair rule;
  - "no interrupting navigation";
  - the project address on the phone only;
  - the CSV filter;
  - spike passed on 2026-12-14, button opened the app directly.
- Modify: `HOW-TO-PUBLISH.md`. Add a new section, "סבא מבקש מסלול מ-Claude": point to the folder "הגדרת Claude לסבא" and its README, then the phone test.

- [ ] **Step 1: The full check**

Run: `npx tsc --noEmit && npm test && npx vite build && npx playwright test`
Expected: all unit tests and all e2e tests pass (13 old + the new ones).

- [ ] **Step 2: Commit and push**

```bash
git add DECISIONS.md HOW-TO-PUBLISH.md
git commit -m "Docs: Grandpa asks his own Claude for a route"
```

Push with the gh credential helper (see memory `saba-map-app`).

- [ ] **Step 3: Check the builds and the live site**

Both `build-apk` and `build-data` must end in success.
- The APK check step "Check that sabamap:// links open the app" passes.
- `curl https://hagarrum-hash.github.io/saba-map/open.html` has no `#ua`/`#direct`.

Then tell the family:
- reinstall the APK;
- set up the project with the README;
- run the test request.
