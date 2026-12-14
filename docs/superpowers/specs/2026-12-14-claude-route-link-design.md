# Grandpa asks his own Claude for a route; a link opens it in "מפה"

Date: 2026-12-14. Status: waiting for the family's approval.

## Intent

Grandpa wants to plan walks **on his own**, without asking the family, and
finds tapping points on the map hard. He plans **at home, before leaving**,
with internet. He usually **drives to a starting point** (a parking area or a
trailhead) and walks from there. He has the Claude app with a **paid
subscription** (Pro or Max). The family wants it **free**: no API key and no
new costs.

So: Grandpa writes, or dictates, what he wants in his own Claude app. Claude
answers in a few simple Hebrew lines plus one link. Tapping the link opens
"מפה". The app plans the route **itself, offline, on its own trail network**
and shows the usual route card (length along the trail, time with climbs,
elevation graph, "שמור", "צא לדרך").

The spike passed on 2026-12-14 on the real phone. A link in Claude's reply
opened `open.html`, and its button opened the app directly (`sabamap://`),
with no "open in Chrome" step.

## Goals

- Grandpa gets a route from a description in words, using only his phone.
- Claude only **chooses places** (start, stops, destination) from the app's own
  place list, plus "out and back". The app's router (`Router.route`, A* on
  `routing.bin`) draws the line. Claude never draws or invents a route.
- Grandpa sees the real route and its real numbers before he walks.
- No cost beyond Grandpa's existing subscription. No server, no new accounts.

## Non-goals (for this version)

- The app making loops by itself. A loop is Claude choosing 2–3 stops that
  form one; the router connects them.
- Claude seeing the trails (trails-index) or the elevation.
- Voice answers, iOS, or the web (PWA) version: only the Android app is on the
  phone.
- Changing the paid in-app assistant. It stays off and untouched.

## Anti-goals (a failure even if it "works")

- A route that leaves the app's network, or coordinates Claude made up that
  the app silently accepts.
- A link interrupting navigation that is already running.
- Anything that needs a server, a new account, a paid key, or personal details
  (home address, phone numbers) in the repo.
- A distance without "לאורך השביל" or "בקו אווירי" (CLAUDE.md rule).

## Approaches considered

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Grandpa's Claude app + a link that opens "מפה" | Free on his subscription, Claude understands free text. Needs internet at planning time (fine: he plans at home). Two app switches. | **Chosen** by the family; spike passed |
| B | No LLM: dictation in "חפש מקום" plus big buttons (where, how far, out and back) | Free and offline, no app switching, but no free text | Not now; may come later |
| C | In-app chat over the Anthropic API (already built) | Smoothest, but costs money per use | Rejected: must be free |
| D | A claude.ai artifact that asks Claude | Grandpa's personal account is outside the family's organization; the 21 MB network would have to live there | Rejected |

## The link

Claude writes an **ASCII-only** https link, so no Hebrew or spaces can break it:

```
https://hagarrum-hash.github.io/saba-map/open.html?p=32.54959,35.35590&p=32.61768,35.34894&back=1&km=6
```

- `p`: 1 to 8 points in walking order, each `lat,lon` with 5 decimals, copied
  from the place list. With a single `p`, the route starts at Grandpa's GPS
  position (like "חפש מקום").
- `back=1`: walk back the same way (the reverse is appended, as in
  `scripts/plan-route.ts` and the assistant).
- `km`: the most Grandpa asked to walk, if he said. The app warns when the
  route is longer.
- An optional `v=1` version marker. Unknown parameters are ignored.

`open.html` stays as in the spike: one big "פתח במפה" button that sends
`intent://open?<same query>#Intent;scheme=sabamap;package=…;end`, with the
"app not installed" fallback. The test texts ("לבדיקה של המשפחה", the second
direct link, the user agent) go away. The page can say in words what is coming
("מסלול עם 3 נקודות, הלוך וחזור"), but not place names: the link carries none.

## In the app

`src/linkOpen.ts` becomes the real handler. The spike's "הבדיקה הצליחה" toast
is removed.

1. **Parse** (`parsePlanLink(url)`, a pure function with unit tests). Accept
   only the `sabamap:` scheme and host `open`, 1–8 points inside Israel's
   bounds, `back` 0/1, `km` 0.5–40. Anything else shows "הקישור לא תקין.
   בקשו מ-Claude קישור חדש."
2. **Don't interrupt navigation.** If `isNavigating()`, show a toast: "הגיע
   מסלול חדש מ-Claude. הוא לא יוחלף באמצע ניווט. פתחו את הקישור שוב אחרי
   הסיום." Do nothing else.
3. **Name the points.** For each point, the nearest place in `places-index.json`
   or My points within 300 m, using the same loading as `searchUi.ts`. A
   point with no place near it is called "נקודה במפה". This also shows when
   Claude made up coordinates: Grandpa sees names that don't match what Claude
   said.
4. **Route** with `ms.router.route(points)`. With a single point, start at the
   GPS fix. Without a fix after a short wait (about 10 s), open
   `planRouteScreen` with the destination, so he taps the start, as
   `searchUi.routeTo` does.
5. **Show it** with `showPlanned(...)`:
   - title "מסלול מ-Claude: אל <last place>", or "<first> ובחזרה" for out
     and back;
   - an explanation line listing the stops in order;
   - when `km` is given and the route is longer: "המסלול יצא X ק״מ לאורך
     השביל, יותר מ-Y ק״מ שביקשת." Out and back counts the full length.
6. **Failures** reuse the messages from `searchUi.routeTo` (a point far from
   any trail; no connection between points) and fall back to
   `planRouteScreen`.
7. Links that arrive before the map is ready (first start, download) are
   handled once the map screen exists. `getLaunchUrl` already covers this.

A test hook, `window.__openLink(url)`, lets the Playwright tests send a link
without Android.

## Asking Claude from the app

In "המסלולים שלי", next to "חפש מקום": a button **"בקש מסלול מ-Claude"**.

- It opens the address of Grandpa's Claude project, which the family pastes
  once in "הגדרות למשפחה" (a new field, stored only on the phone like the
  contact number). It is hidden when the field is empty.
- On Android, navigating the WebView to an external https address hands it to
  the system, which should open the Claude app. **This must be checked on the
  phone.** If it opens a browser instead, the fallback is a short text in the
  app: "פתחו את אפליקציית Claude ובחרו את הפרויקט 'מסלולים במפה'."

## Setting up Claude on Grandpa's account (family, once, on a computer)

A script, `scripts/claude-project.ts`, writes a folder on the Desktop,
"הגדרת Claude לסבא". The folder is not in the repo. It contains:

- `places.csv`: the app's place list for Claude. Columns are name, Hebrew
  kind, lat, lon and other name. Only rows with a Hebrew name, and only kinds
  useful for walks: parking, spring, viewpoint, peak, reserve, ruins,
  waterfall, cave, stream, water, drinking water, camp, landform, and
  villages/towns. "attraction" is dropped: its rows are mostly shops. Aim
  for a file Claude can search well; project search handles the rest.
- `instructions.txt`: the project instructions (below).
- `README.txt` in Hebrew: create the project "מסלולים במפה" at claude.ai,
  paste the instructions, upload the CSV, copy the project address into the
  app's family settings, then send one test request.

**What the instructions tell Claude:**

- Who it helps: an older man who walks about 4 km/h, usually drives to the
  starting point, and hikes mainly in the Jezreel Valley and the north.
- Answer in short, simple Hebrew: at most four short lines, then the link.
- Choose every point **only** from `places.csv` and copy its lat and lon
  exactly. Never write coordinates that aren't in the file. If a place isn't
  there, say so and suggest the nearest ones that are.
- The start is usually a parking area or a trailhead (kind "parking", or a
  village or reserve).
- Use 1–8 points in walking order, `back=1` for out and back. A loop is 2–3
  stops that come back to the start. `km` is what he asked for.
- Distances Claude mentions are "בקו אווירי" only. The app shows the real
  length "לאורך השביל". Tell him to check that length and the time in the app
  before going, and to ask again if it's too long.
- No personal questions. No medical or weather promises.

The exact wording is written during the build and tested with a few requests
in Hebrew.

## Testing

- Unit tests: `parsePlanLink` (valid, too many points, outside Israel, bad
  numbers, unknown params) and point naming.
- e2e tests (Playwright, web build with the test hook):
  - a two-point out-and-back link shows a card with the right title and
    "ובחזרה";
  - a link during navigation does not replace the route;
  - a `km` that is too small shows the warning.
- CI: the existing APK check for the `sabamap` scheme stays.
- On the phone, by the family:
  - "בקש מסלול מ-Claude" opens the Claude app;
  - one real request from Grandpa's Claude produces a route card;
  - the "צא לדרך" flow works from it.

## Left to the builder

- The exact Hebrew wording on the card, the toasts and `open.html`.
- How long to wait for a GPS fix.
- The CSV's exact filter, and whether to round coordinates.
- The instructions' exact text, tuned by trying a few requests.
- Recording the decisions in DECISIONS.md, and the family steps in
  HOW-TO-PUBLISH.md.
