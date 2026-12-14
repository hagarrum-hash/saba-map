# Stage 1: full screen from the regular screen, dragging the route, a readable map

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Stage 1 of the spec: a full-screen map from the main screen, route
editing by press-and-hold dragging, and style changes so that streams, names
and cemeteries show earlier and clearer.

**Architecture:**
- Style-only changes go in `mapStyle.ts`.
- `mapScreen.ts` gets two things:
  - a "מסך מלא" map button with its bar;
  - a long-press drag detector on the route layer, `setRouteDrag`.
- A pure `routeEdit.ts` decides where a dropped point goes among the
  waypoints.
- `planUi.ts` wires dragging into the route card and the route full screen,
  with one undo.

**Tech Stack:** TypeScript, MapLibre GL 6, Vitest, Playwright (Pixel 7).

**Spec:** docs/superpowers/specs/2026-12-14-readable-map-points-editing-design.md

## Global Constraints

- Every distance says "לאורך המסלול" or "בקו אווירי".
- The emergency button is always visible.
- Never interrupt navigation:
  - no dragging during navigation;
  - full-map taps open no cards.
- Colours must work for red/green colour blindness. Streams are blue.
- At most 8 route points (`MAX_POINTS`).

## Review Focus

1. **A pan must never edit the route.** A drag that starts on the line
   without a hold, a pinch, or a hold that moves before 500 ms all just move
   the map.
2. **After a drop the map must not stay frozen.** If the re-plan fails, or
   the card closes during the re-plan, `dragPan` is enabled again and no
   stray click opens a trail card.
3. **The way back mirrors the way out.** An out-and-back route edited by
   dragging stays out and back.
4. **The new point goes in the right leg.** A drag near the end of a loop
   must not reorder the loop.
5. **Leaving the main full screen restores everything.** A route link,
   "חזרה" or navigation must not leave buttons hidden.

---

### Task 1: A readable map (style)

**Files:**
- Modify: `src/mapStyle.ts`
- Modify: `src/legend.ts` (a `STREAM` colour)
- Test: `src/mapStyle.test.ts`

The basemap layers, the trail labels and the POI names change:

- **`water_stream`:**
  - minzoom 11;
  - colour `STREAM.hex = "#1565C0"`;
  - width interpolated 11→1, 14→2.5, 17→4.
- **`water_waterway_label`:**
  - minzoom 12;
  - text colour `STREAM.hex`;
  - halo white 2.5;
  - font `FONT_BOLD`;
  - size 15–19.
- **`roads_labels_minor`:** minzoom 13.
- **`trail-labels`:** minzoom 12.
- **POI names** show from zoom 13 (the text `step` moves from 15 to 13).
- **A new `landuse_cemetery` fill** for kind cemetery: `#BDBDBD`, right after
  `landuse_park`. `landuse_park`'s colour case no longer includes cemetery.

- [ ] Write the test "streams, names and cemeteries show early" with these
      assertions:
  - the `water_stream` minzoom is 11 and its colour is `STREAM.hex`;
  - the `water_waterway_label` minzoom is 12;
  - the `roads_labels_minor` minzoom is 13;
  - the `trail-labels` minzoom is 12;
  - the pois `text-field` step threshold is 13;
  - a `landuse_cemetery` layer exists with colour `#BDBDBD`.

  Run `npx vitest run src/mapStyle.test.ts` and expect it to FAIL.
- [ ] Implement. Run the tests and expect them to PASS. Commit.

### Task 2: Full screen from the regular screen

**Files:**
- Modify: `src/ui/mapScreen.ts`, `src/styles.css`
- Test: `e2e/fullmap.spec.ts`

**Interfaces:** Uses `setFullMap` and `setBottom` (already in MapScreen).
`cancelModes` already ends both.

- **The button.** A "מסך מלא" map button (`.btn-fullmap`, top left of the
  map) calls `ms.setFullMap(true)` and
  `setBottom(.full-bar: "איפה אני?", "חזרה")`. "חזרה" calls
  `setBottom(null)` and `setFullMap(false)`. The button is hidden while
  `fullMap` or `hasTopPanel` is on.
- [ ] Write the e2e "the map in full screen from the regular screen":
  - after install, "מסך מלא" hides `.main-buttons`, `.legend-strip`, `.zoom`
    and `.btn-fullmap`;
  - "חירום" stays visible;
  - the bar has "איפה אני?" and "חזרה";
  - "חזרה" brings the main buttons back.

  Expect FAIL.
- [ ] Implement. Expect PASS. Commit.

### Task 3: Dragging the route line

**Files:**
- Create: `src/routeEdit.ts`, `src/routeEdit.test.ts`
- Modify: `src/ui/mapScreen.ts` (`setRouteDrag`), `src/ui/planUi.ts`
- Test: `e2e/drag.spec.ts`

**Interfaces:**

- `editWaypoints(coords: LonLat[], waypoints: LonLat[] | undefined, outAndBack: boolean): { out: LonLat[]; wps: LonLat[] }`
  - `out` is the outward half of an out-and-back route, otherwise `coords`.
  - `wps` is the waypoints if known, otherwise `[out[0], out.at(-1)]`.
- `insertVia(out: LonLat[], wps: LonLat[], grab: LonLat, drop: LonLat): LonLat[]`
  - Finds each waypoint's index along `out`, searching forward from the
    previous one.
  - Finds the leg whose index range holds the coordinate nearest `grab`.
  - Inserts `drop` after that leg's first waypoint.
- `MapScreen.setRouteDrag(fn: ((grab: LonLat, drop: LonLat) => void) | null)`
  - The press must be on `my-route` / `my-route-casing` (box of 14 px).
  - Hold 500 ms without moving more than 8 px and with one finger: the line
    lifts. A `measure` point follows the finger, `dragPan` is disabled, and
    `navigator.vibrate?.(30)` runs.
  - Release calls `fn`, enables `dragPan`, clears the point and swallows the
    next click.
- `PlannedOptions` gains:
  - `previous?: { coords; lengthM; byClass; snapM; opts }` for "בטל שינוי";
  - `startFull?: boolean`, to reopen the route full screen after a drag made
    there. It is never passed on.

**Steps:**

- [ ] **Unit tests (`src/routeEdit.test.ts`):**
  - A→B gives `[A, drop, B]`.
  - With `[A, B, C]`, a grab in the B→C leg gives `[A, B, drop, C]`.
  - A loop `[A, B, C, A]` with a grab near the end, in the C→A leg, gives
    `[A, B, C, drop, A]`.
  - `editWaypoints` of an out-and-back built from `out` returns `out` exactly.

  Expect FAIL, then implement, then PASS.
- [ ] **E2e (`e2e/drag.spec.ts`)** "press, hold and drag the route line; undo;
      a quick pan changes nothing". Plan at Tabor by two taps, then:
  1. A quick drag from the route's middle moves the map, and the length text
     is unchanged.
  2. Hold 700 ms there, then move 80 px and release. "בטל שינוי" appears and
     the length changes.
  3. "בטל שינוי" brings the first length back.

  Expect FAIL.
- [ ] **Implement in `showPlanned`:**
  - register the drag unless navigating;
  - clear it on card close (`onClose`), at `startNavigation`
    (`cancelModes`), and in `cancelModes`;
  - `fullView` registers it again with `startFull`.
- [ ] **On drop:**
  - insert the point with `insertVia`;
  - at more than `MAX_POINTS`, show the toast "אפשר עד 8 נקודות במסלול";
  - call `router.route`. On failure keep the route and show a toast, "far"
    or "no-connection";
  - for out and back, mirror the new route;
  - `showPlanned(new, { ...opts, waypoints: newWps, explanation: "המסלול שונה בגרירה.", previous, startFull })`.

  Expect PASS. Commit.

### Task 4: Review and publish

- [ ] Run the full suite. A fresh reviewer (opus) reviews the branch, then one
      fix pass. A DECISIONS.md section.
- [ ] Merge, push and check both builds. The APK contains "מסך מלא" and
      "בטל שינוי".
