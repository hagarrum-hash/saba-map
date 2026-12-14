# Full Map and Yellow Route Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:**
- A yellow route with a black outline.
- "הצג במסך מלא" on route cards.
- Navigation in a narrow bottom bar.

**Architecture:**
- `MapScreen` gets `setFullMap(on)`, `setZoomButtons(on)` and `whereAmI()`. Visibility comes from flags: main buttons and legend are hidden when full **or** a top panel is shown.
- Navigation uses the unused `setBottom` host.
- `showPlanned` gets a full-screen view.
- `mapStyle` draws the route casing and the route above the trails.

**Spec:** `docs/superpowers/specs/2026-12-14-full-map-yellow-route-design.md`

## Global Constraints

- Hebrew RTL with big buttons. The emergency button is always visible.
- Rotation stays off.
- The texts the existing e2e tests rely on stay: `.nav-panel`, "נשארו", "הלכת", "סיים", "יצאת מהמסלול", "הגעת לסוף המסלול".
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A route link in full screen:** the bar and full mode end, and the link's card shows. Tested in Task 2's e2e.
2. **"סיים" after the "כפתורים" toggle:** the normal screen is fully back (zoom, legend, main buttons). Tested in Task 3's e2e.
3. **An off-route alert in the bottom bar:** visible above the bar's text, while the map stays usable. `navigation.spec` checks "יצאת מהמסלול".
4. **A yellow route over a yellow-marked trail:** the black outline is wider than any trail. The style unit test checks the order and widths.
5. **Planning modes (top panel) while full:** they can't be reached, because the bar has no planning buttons. `cancelModes` also clears full mode.

### Task 1: The yellow route (style and legend)

- [ ] **Unit test** in `src/mapStyle.test.ts`, named `the route is yellow with a black outline, above the trails`:
  - layers `my-route-casing` and `my-route` exist, and their indices are greater than the index of `trail-lane-1`;
  - `my-route` has line-color `#FFE500`;
  - the casing has line-color `#000000`;
  - at zoom 14 the casing width is greater than the route width, which is greater than 14.

  Run it, and check that it FAILS.
- [ ] **Implement:**
  - `legend.ts`: `MY_ROUTE = { hex: "#FFE500", casing: "#000000", labelHe: "המסלול שלי" }`.
  - `mapStyle.ts`: the casing and the route go after the trail layers and before `measure-*`.
  - `legendScreen.ts`: the swatch is black 18 with yellow 10 on top. The text becomes "קו צהוב עבה עם שוליים שחורים: המסלול שבחרתם."
- [ ] Run `npm test` and check that everything passes. Then commit.

### Task 2: Full screen after planning

- [ ] **e2e** `e2e/fullmap.spec.ts`, test `full screen: only the map, a narrow bar, back to the card or the menu`:
  1. Plan by tapping at Tabor (as in `e2e/plan.spec.ts`), then click "הצג במסך מלא". Expect:
     - `.sheet` count 0;
     - `.zoom`, `.main-buttons` and `.legend-strip` hidden;
     - the button "חירום" visible;
     - `.full-bar` with "צא לדרך", "חזרה" and "תפריט";
     - the map height greater than 60% of the viewport;
     - the route source has 1 feature.
  2. Click "חזרה": the card heading "המסלול שתכננת" is back.
  3. Full screen again, then "תפריט": `.main-buttons` and `.zoom` visible, `.full-bar` count 0, and the route source still has 1 feature.
  4. Full screen again, then `__openLink(L)`: `.full-bar` count 0, and the heading `/^מסלול מ-Claude/` is visible.

  Run it, and check that it FAILS.
- [ ] **Implement:**
  - `mapScreen.ts`: the flags, `setFullMap`, `setZoomButtons` and `whereAmI`. `cancelModes` also calls `setBottom(null)` and `setFullMap(false)`.
  - `planUi.ts`: "הצג במסך מלא" (`ICONS.map`, full width, after "צא לדרך") calls `fullView(ms, args, opts)`. That closes the card, sets the route again, calls `setFullMap(true)`, fits the bounds with padding 40, and shows the bar `.full-bar` with "צא לדרך", "חזרה" and "תפריט".
  - `styles.css`: `.full-bar` is a narrow row with `btn-small` buttons.
- [ ] Run the e2e and check that it passes, then commit.

### Task 3: Navigation in a bottom bar

- [ ] **e2e** in `fullmap.spec.ts`, test `navigation: a narrow bar at the bottom; "כפתורים" shows only zoom and where am I`:
  1. Plan, then "צא לדרך". Expect:
     - `.nav-panel` visible, with its top below the middle of the viewport;
     - `.zoom` and `.main-buttons` hidden.
  2. "כפתורים": `.zoom` visible, the button "איפה אני?" visible inside `.nav-panel`, and "המסלולים שלי" count 0.
  3. "סיים": `.main-buttons`, `.zoom` and `.legend-strip` visible.

  Run it, and check that it FAILS.
- [ ] **Implement** in `routesUi.startNavigation`:
  - use `ms.setBottom(panel)` and `ms.setFullMap(true)` instead of `setTopPanel`;
  - the panel is `.nav-panel.nav-bottom`: the alert box first, then a row with the texts and "סיים", and the toggle "כפתורים", which shows "איפה אני?" and calls `ms.setZoomButtons`;
  - `finish()` calls `setBottom(null)`, `setFullMap(false)` and `setZoomButtons(false)`.
- [ ] Run `npx playwright test` (all of it) and check that everything passes, then commit.

### Task 4: Publish

- [ ] Final review by a fresh reviewer, then one fix pass. Merge, push, check both builds, and check that the APK contains "הצג במסך מלא".
