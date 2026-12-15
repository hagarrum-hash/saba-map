# A readable map, points with descriptions, ready hikes, route dragging

Date: 2026-12-14. Status: the family answered the open questions and asked
me to continue alone ("תמשיך לעבוד לבד"). Calls marked *(my call)* are mine.

## Intent

Grandpa (colour blind red/green, elderly) finds the map hard to read:

- he has to zoom in a lot before trails, streams or streets have names;
- there are "not enough streams and routes";
- landmarks are missing (a cemetery is not marked);
- points have no description.

The family also wants:

- a full-screen map from the regular screen, not only after planning;
- a way to change a route (also one from Claude) by dragging its line.

## The family's answers (14 Dec)

| Question | Answer |
|---|---|
| "Not enough routes and streams" | Both: streams and trails missing or nameless on the map, and a list of ready hikes |
| Sources for descriptions | All free sources: OSM, Hebrew Wikipedia / Wikidata, and the state's open data where the licence allows |
| Editing a route | Drag the line (like Google Maps) |
| Points along a route | Points on the map; a tap opens a description. The planned route's card says which points it passes |

## What the other apps use (research, 14 Dec)

- **Amud Anan:** more than 20,000 points written by its users over the years.
  It also sells topographic maps (Shvil Net 1:25,000 and 1:50,000) inside the
  app.
- **Off Road:** its store page doesn't say where its map and points come from.
- **Google Maps:** its own data and user contributions.

None of these may be copied. The free, open sources:

- **OpenStreetMap:** names, the `description` and `wikipedia`/`wikidata` tags,
  and many kinds of points we don't extract yet.
- **Hebrew Wikipedia and Wikidata:** a short description for every place with
  an article, and places with coordinates that OSM doesn't link to.
- **data.gov.il:** a spring catalogue from the Water Authority (CC BY) and
  "national sites" from the Environment Ministry (no licence stated).
  - Automated download is refused (HTTP 403). I will not work around that.
  - So no state data goes in automatically now. The family can download the
    spring CSV in a browser, and it could then be added (follow-up).

## Constraints (unchanged)

- Free.
- No network at runtime: everything comes from the build.
- No Israel Hiking Map or Mapeak servers.
- No personal data in the repo.
- The emergency button is always visible.
- Never interrupt navigation.
- Every distance says "לאורך המסלול" or "בקו אווירי".
- Colours must work for red/green colour blindness.

## Design, in three published stages

### Stage 1: in the app only (no new map files)

1. **Full screen from the regular screen.**
   - A labelled "מסך מלא" button on the map (top left; the zoom buttons are
     on the left middle) *(my call)*.
   - Full screen hides the buttons, legend and zoom, as the route full screen
     does. The top bar with "חירום" stays.
   - A narrow bottom bar holds "איפה אני?" and "חזרה".
   - One finger moves the map, two fingers zoom.
   - Taps open no cards there, as in the other full-map modes (stage 2 opens
     point descriptions there).
2. **Drag the route line.**
   - Works while a planned route's card or its route full screen is shown:
     manual, Claude link, assistant, place search, out-and-back.
   - **Press and hold the line about half a second; it lifts** (a marker and
     a short vibration). Then drag and let go. *(my call)* A plain pan is
     never an edit: Grandpa pans a lot, and an accidental edit is worse than
     a slower one.
   - The dropped point becomes a new via point between the two route points
     around where the line was grabbed. The route is planned again on the
     offline network.
   - Out and back: the outward way changes and the way back mirrors it.
   - "בטל שינוי" on the card undoes the last drag.
   - A failed re-plan (the point is far from any path) keeps the old route
     and says why.
   - No dragging during navigation.
3. **A readable map.** The style only: the basemap already has the data.
   - **Streams:**
     - basemap streams are drawn from zoom 11 (now 14), in a clear blue that
       is safe for red/green colour blindness, and wider;
     - stream names from zoom 12 (now 13), larger, in blue with a white halo.
   - **Street and path names** from zoom 13 (now 15).
   - **Marked trail colour labels** from zoom 12 (now 13).
   - **Point names** from zoom 13 (now 15).
   - **Cemeteries:** a grey area, not park green.

### Stage 2: more points, with descriptions (new map data)

1. **More kinds of points from OSM.** Landmarks for finding one's way:
   - cemetery;
   - tomb (קבר);
   - place of worship (synagogue, church, mosque);
   - memorial or monument;
   - water tower;
   - antenna or mast;
   - fuel station;
   - well or cistern;
   - waterfall;
   - shelter.

   Each kind has its own icon. The icons are told apart by shape, not by
   red/green.
2. **A description for each point**, in this order of preference:
   - OSM `description:he` / `description`;
   - the first paragraph of the Hebrew Wikipedia article (from the
     `wikipedia` or `wikidata` tag);
   - otherwise the kind in words.

   The source is named, so the licence is followed.
3. **Places from Wikidata** with coordinates in Israel and a Hebrew article,
   when no OSM point is within 150 m.
4. **A tap on a point opens a card:**
   - name and kind;
   - the description;
   - the air distance from Grandpa;
   - "תכנן מסלול לכאן".

   Not during navigation.
5. **Streams from OSM** (`waterway=stream|river|wadi`, not drains or pipes)
   get their own layer: lines and names from zoom 11. Stage 1 found that the
   basemap has no streams below zoom 13 (checked 15 Dec). With this layer,
   the basemap's own streams are not drawn, so nothing is drawn twice.
6. **The route card lists the points the route passes.**
   - Each point within 100 m of the route *(my call)*.
   - In order, with the distance "לאורך המסלול" from the start.
   - At most 12, most notable first *(my call)*.

### Stage 3: ready hikes

1. **"טיולים מוכנים"** in "המסלולים שלי": named OSM hiking routes of 2–20 km
   *(my call)*:
   - closest first;
   - each with its length "לאורך המסלול", climb, time, marked share, start
     point and the points along it (stage 2).
2. **Wikipedia descriptions** for routes that have one.
3. **A hike opens as a planned route card.** Full screen, "צא לדרך" and
   dragging all work on it.

## Non-goals

- User-written points or reviews.
- Photos (they would need the network or a lot of storage).
- Any paid or closed data.

## Left to the builder

- Icon drawings.
- Exact zooms and sizes within the stated ranges.
- How the long press is detected (touch and mouse).
