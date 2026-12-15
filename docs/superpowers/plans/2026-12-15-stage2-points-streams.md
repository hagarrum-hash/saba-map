# Stage 2: more points, their texts, points along a route, streams from OSM

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Stage 2 of the spec:
- landmark points;
- texts from OSM and Hebrew Wikipedia;
- a point card;
- the list "בדרך תעברו ליד" on the route card;
- OSM streams from zoom 11.

**Architecture:**
- **Pipeline:**
  - `poi_kinds.py` holds the pure rules, so it can be tested without osmium;
  - `pois.py` writes desc/wp/wd;
  - `wiki.py` adds the texts, the Wikidata places and the index `pois-index.json` (each tile point gets an index "i");
  - `streams.py` writes the lines;
  - `build.sh`, `manifest.py` and `build-data.yml` know the new files: `pois.pmtiles` v2, `pois-index.json`, `streams.pmtiles`.
- **App:**
  - legend kinds;
  - `alongRoute.ts` (pure);
  - `poiIndex.ts` and `poiCard.ts`;
  - `planUi` lists the points;
  - `mapScreen` opens a point's card from a tap, and also in the regular screen's full screen;
  - `mapStyle` adds the streams layers.

**Spec:** docs/superpowers/specs/2026-12-14-readable-map-points-editing-design.md (Stage 2)

## Global Constraints

- Free.
- No network on the phone.
- No personal or project data in requests to Wikimedia: the User-Agent is generic.
- The Wikipedia licence (CC BY-SA): the source is named on every card that shows such a text.
- Icons differ by shape. Colours are safe for red/green colour blindness.
- Not during navigation: no point cards (taps in full map are blocked).
- Every distance says "לאורך המסלול" or "בקו אווירי".

## Review Focus

1. **The data build in GitHub Actions** (not run locally: no osmium or tippecanoe here). Check:
   - every "need" or "built" call and every version;
   - the workflow's "complete" check;
   - that a failing Wikipedia call never fails the build;
   - that the bbox crop is the same as for the other files.
2. **The texts.**
   - Brackets with other-language names are removed.
   - Texts are cut at a sentence.
   - A Wikidata place near an OSM point gives its text to that point, and is not added twice.
   - A place across the border is left out.
3. **Point taps.**
   - Never during navigation or in the route's full screen.
   - Allowed in the regular screen's "מסך מלא".
   - A family point (star) is still checked first.
4. **"בדרך תעברו ליד":**
   - it is fast with thousands of points (a box prefilter);
   - an out-and-back route lists each point once;
   - it is not shown when the card is already closed.
5. **Phones that update from the old data.** The manifest gains `pois-index.json` and `streams.pmtiles`, and `pois.pmtiles` changes:
   - the update downloads only these;
   - an app without the new files still works, without texts or streams.

## Tasks (done in this order)

1. **Pipeline.** poi_kinds + tests, pois.py, wiki.py + tests (network checked once by hand: Mount Tabor area), streams.py + tests, build.sh, manifest.py, build-data.yml.
2. **App.**
   - legend kinds, with a test that the app knows every kind the build writes;
   - alongRoute + tests;
   - the point card and the route card list, tested by the e2e `points.spec.ts` with a local fixture (`scripts/e2e-data-fixture.mjs`);
   - the streams style test.
3. **Review and publish.**
   - full suite;
   - opus reviewer and one fix pass;
   - DECISIONS;
   - merge and push;
   - check the data build (the texts and stream counts in its log) and the APK.
