# More Points in a Planned Route Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The route card gets "הוסף עוד נקודה", so a route can get more stops or close into a loop. Two taps then the card stays the common case.

**Architecture:**
- `showPlanned` learns the route's waypoints.
- A new add mode in `src/ui/planUi.ts` re-plans through all points after each tap, with the existing `Router`, and returns to `showPlanned`.
- A pure `closesLoop` in `src/geo.ts` decides the loop title.
- Callers that know their points pass them: tap planning, "חפש מקום" and Claude links.

**Tech Stack:** TypeScript 7, Vite 8, MapLibre 6, Vitest, Playwright (Pixel 7).

**Spec:** `docs/superpowers/specs/2026-12-14-multi-point-planning-design.md`

## Global Constraints

- Hebrew RTL big buttons (`button()`, `h()`, `toast()`); distances say "לאורך המסלול" or "בקו אווירי".
- At most 8 points (`MAX_POINTS = 8`).
- A loop has 3 or more points, with the last within 50 m of the first.
- The two-tap planning flow, and its texts that the existing e2e tests check, stay unchanged.
- No network loads, nothing new stored.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A ninth point.** No tap is accepted, and Grandpa is told: "אפשר עד 8 נקודות". Covered by the e2e step "max points" in Task 2, which uses a link with 8 points.
2. **Navigating a loop.** It must not say "הגעת לסוף המסלול" at the start; arrival comes at the end. Covered by the unit test "loop: not arrived at the start, arrives at the end" in Task 1.
3. **A tap far from any path while adding.** There is a message, the length is unchanged, and the point is not added. Covered by the e2e step "far tap" in Task 2.
4. **Undo back to two points.** "בטל נקודה אחרונה" is not shown at 2 points, so the route can't be undone into nothing. Covered by the e2e step "undo" in Task 2.
5. **A route link while adding.** Add mode ends, and the link's card is shown, as with planning. This is covered by `cancelModes`; Task 2 checks that the banner is gone after a link.

---

### Task 1: `closesLoop`, and a loop navigation guard

**Files:**
- Modify: `src/geo.ts` (add `closesLoop`). Test: `src/geo.test.ts`.
- Test: `src/navTracker.outback.test.ts` (one more case).

**Interfaces:**
- Produces `closesLoop(points: LonLat[], maxM?: number /* 50 */): boolean`.

- [ ] **Step 1: Failing tests**
  - `geo.test.ts`, test `closesLoop`:
    - true for `[[35.38,32.68],[35.39,32.68],[35.3801,32.6801]]`;
    - false for 2 points, even when they are equal;
    - false when the last point is 200 m from the first.
  - `navTracker.outback.test.ts`, test `loop: not arrived at the start, arrives at the end`:
    - build a square loop of about 2 km that starts and ends at the same point, using the file's helpers;
    - feed the start point: expect `arrived` false;
    - walk the loop with the file's walk helper: expect `arrived` true at the end, and `walkedM` growing.
- [ ] **Step 2: Run them.**
  Run: `npx vitest run src/geo.test.ts src/navTracker.outback.test.ts`.
  Expected: `closesLoop` fails because it is not exported. The loop navigation test may pass at once; it guards existing behaviour.
- [ ] **Step 3: Implement `closesLoop`** with `airDistanceM`.
- [ ] **Step 4: Run the tests and check that they pass.**
  Run: `npx vitest run src/geo.test.ts src/navTracker.outback.test.ts`, then `npm test`. Expected: all pass.
- [ ] **Step 5: Commit** with the message "Geo: closesLoop; navigation on a loop".

### Task 2: "הוסף עוד נקודה" and add mode

**Files:**
- Modify: `src/ui/planUi.ts`:
  - `showPlanned` opts get `waypoints?: LonLat[]` and `loop?: boolean`;
  - new `addPoints(ms, waypoints, current)`;
  - `planRouteScreen.compute` passes `waypoints: points`.
- Modify: `src/ui/searchUi.ts`. `routeTo` passes `waypoints: [[fix.lon, fix.lat], end]`.
- Modify: `src/linkOpen.ts`. It passes `waypoints: points` when `!link.back`.
- Test: `e2e/loop.spec.ts` (new).

**Interfaces:**
- Consumes `closesLoop` (Task 1); `ms.router.route(points): Promise<RouteResult>`; `ms.setTopPanel`, `ms.setClickHandler`, `ms.setRoute`; `setMarkers`.
- Produces the card button "הוסף עוד נקודה" and the add-mode banner (class `add-banner`). The banner has:
  - the text "לחצו על הנקודה הבאה";
  - a line "עד עכשיו: X לאורך המסלול";
  - the buttons "חזור להתחלה", "בטל נקודה אחרונה" and "סיום".

- [ ] **Step 1: Failing e2e tests** in `e2e/loop.spec.ts`. Use the helpers `mapIdle`, `tapAt` and install from `e2e/plan.spec.ts`; the map is at Tabor (`jumpTo({center:[35.386,32.6885],zoom:14.3})`).
  1. **`a loop: two taps, one more point, back to the start`**
     - Plan by tapping `35.3830,32.6895` → `35.3920,32.6870`, and read the length text (L1).
     - Click "הוסף עוד נקודה". Expect `.add-banner` with "לחצו על הנקודה הבאה" and `/עד עכשיו: .* לאורך המסלול/`. "בטל נקודה אחרונה" has count 0.
     - **far tap:** tap the sea at `34.55,32.30` after `jumpTo` there. Expect `/רחוקה מכל שביל או דרך במפה/`; the "עד עכשיו" text is unchanged. Then jump back to Tabor.
     - Tap `35.3870,32.6850`. "בטל נקודה אחרונה" becomes visible.
     - **undo:** click "בטל נקודה אחרונה". Expect the "עד עכשיו" length to equal L1's number. Tap `35.3870,32.6850` again.
     - Click "חזור להתחלה". Expect:
       - heading "מסלול מעגלי";
       - the length on the card greater than L1;
       - "הלוך וחזור באותה דרך" and "הוסף עוד נקודה" each with count 0.
     - "צא לדרך" → `.nav-panel` is visible and `/הגעת לסוף המסלול/` has count 0 for 3 s → "סיים".
  2. **`max points and a link end add mode`**
     - Open a link with 8 points around Tabor by `__openLink`: `sabamap://open?p=…` with 8 distinct `lat,lon` on the mountain, for example a small ring around `32.6865,35.389` with offsets of about 0.002°. Expect the card, and "הוסף עוד נקודה" with count 0 (8 points).
     - Open a 2-point link `L` (from `e2e/link.spec.ts`), click "הוסף עוד נקודה" → `.add-banner` is visible.
     - Open the link `L` again after 6 s (the deduper window). `.add-banner` has count 0, and the heading `/^מסלול מ-Claude/` is visible.
- [ ] **Step 2: Run them.**
  Run: `npx vite build && npx playwright test e2e/loop.spec.ts`. Expected: FAIL, because there is no "הוסף עוד נקודה".
- [ ] **Step 3: Implement**, in `planUi.ts`:
  - **The card button.** `MAX_POINTS = 8`. In the card's row, "הוסף עוד נקודה" (`ICONS.routes`) shows when `opts.waypoints && !opts.outAndBack && !opts.loop && opts.waypoints.length < MAX_POINTS`. "הלוך וחזור" is hidden when `opts.loop`.
  - **Entering add mode.** `addPoints` calls `closeSheet()`, then `ms.setRoute(current.coords)` (closing clears the route), `setMarkers(ms, points)`, the banner as `ms.setTopPanel(banner)`, and `ms.setClickHandler(tap)`.
  - **Keeping the state.** A stack of `{points, result}` drives undo. A tap re-plans with `points.concat([p])`; the click handler is off while computing.
  - **A failed tap** shows planning's messages in the banner. The far message must contain "רחוקה מכל שביל או דרך במפה".
  - **A ninth tap** gets `toast("אפשר עד 8 נקודות. לחצו על \"סיום\" או \"חזור להתחלה\".", 6000, "toast-warn")`.
  - **"חזור להתחלה"** is a tap at `points[0]`, then finish.
  - **Finishing** calls end, then `showPlanned` with the current result: `{ waypoints: points, loop: closesLoop(points), title: loop ? "מסלול מעגלי" : undefined }`.
  - **Callers** pass `waypoints` as listed under Files.
- [ ] **Step 4: Run the tests and check that they pass.**
  Run: `npx tsc --noEmit && npm test && npx vite build && npx playwright test e2e/loop.spec.ts e2e/plan.spec.ts e2e/link.spec.ts`. Expected: all pass.
- [ ] **Step 5: Commit** with the message "Planning: add points to a route, close a loop". Update DECISIONS.md with a short section, and HOW-TO-PUBLISH.md is not needed.

### Task 3: Publish

- [ ] The full suite: `npx playwright test`. Machine-load timeouts are re-run singly, as before.
- [ ] Final review by a fresh reviewer, then one fix pass.
- [ ] Merge to main and push. Check build-apk and build-data, and check that the APK contains "הוסף עוד נקודה".
