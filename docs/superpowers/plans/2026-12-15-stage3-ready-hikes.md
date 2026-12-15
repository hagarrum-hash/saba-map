# Stage 3: ready hikes

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** "טיולים מוכנים" in "המסלולים שלי". The list shows named OSM hiking routes of 2–20 km, closest first, each with its length "לאורך המסלול", air distance, kind (loop or not), colour and text. Each hike opens as a planned route's card.

**Architecture:**
- **Pipeline:**
  - `hikes_geom.py` (pure: stitch the ways, simplify);
  - `hikes.py` (osmium; reuses trails.py's relation passes and wiki.py's texts) writes `hikes.json`;
  - build.sh / manifest.py / build-data.yml know it (`VERSION [hikes.json]=1`). The workflow reads every versioned file from build.sh.
- **App:**
  - `hikes.ts` (pure: `nearestHikes`);
  - `hikesUi.ts` (list, `showHike`), opened from routesUi;
  - `PlannedOptions.credit` for a hike's Wikipedia text.

**Spec:** docs/superpowers/specs/2026-12-14-readable-map-points-editing-design.md (Stage 3)

## Global Constraints

- Free, no network on the phone, OSM and Wikipedia only.
- Every distance says "לאורך המסלול" or "בקו אווירי".
- Credit for Wikipedia texts: article, shortened, CC BY-SA 4.0.

## Review Focus

1. **`stitch`:**
   - routes with gaps, branches, loops and reversed ways;
   - a relation whose joined piece is less than 70% of it is left out;
   - a figure-eight or a lollipop.
2. **`hikes.py` in Actions (not run here):**
   - imports from trails.py and wiki.py;
   - memory, with one more pass over the PBF;
   - the INT and super-routes are left out;
   - the bbox.
3. **A hike as a route card:**
   - "צא לדרך" (navigation along a line that is not from the router);
   - dragging (waypoints and `at` given);
   - "הלוך וחזור";
   - loop hikes.
4. **The list:**
   - with no position, it goes by the map's centre;
   - no hikes file (old data), or none within 40 km, each gets a message.
5. **The workflow's version loop** reads build.sh correctly.

## Tasks

1. **Pipeline.** hikes_geom + tests, hikes.py, trails.py tags, build.sh, manifest.py and the workflow.
2. **App.**
   - hikes.ts + tests;
   - hikesUi;
   - the routes screen button;
   - credit;
   - e2e `hikes.spec.ts` with a local fixture.
3. **Review and publish.**
