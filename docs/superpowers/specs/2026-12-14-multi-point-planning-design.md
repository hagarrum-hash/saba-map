# More points in a planned route (loops)

Date: 2026-12-14. Status: approved by the family.

## Intent

Grandpa, or the family, wants loops and routes with stops: start, stop, stop,
back to the start. Grandpa finds tapping hard, so the common case stays
exactly as it is: two taps, then the card.

## Design (chosen: add from the card)

- **The card button.** The route card gets "הוסף עוד נקודה" when the app knows
  the route's points: planned by tapping, by "חפש מקום", or from a Claude link.
  It is hidden on out-and-back routes, on closed loops, and at 8 points.
- **Add mode.** The button closes the card but keeps the route and its points
  on the map. A top bar shows "לחצו על הנקודה הבאה" and the length so far
  ("לאורך המסלול"), with three buttons:
  - "חזור להתחלה" adds the start as the last point and shows the card;
  - "בטל נקודה אחרונה" is there only when there are more than 2 points;
  - "סיום" shows the card.
- **Each tap** re-plans through all the points with the router, so the route
  grows on the map right away. A tap far from any path, or with no way
  through, shows the same messages as planning, and the point is not added.
- **The card after adding.**
  - A route that ends within 50 m of its start, with 3 or more points, is a
    loop. Its title is "מסלול מעגלי", and it has no "הלוך וחזור" button.
  - Otherwise the title is the default "המסלול שתכננת".
  - The old title and explanation, such as Claude's stops, are dropped,
    because the route changed.
- **Unchanged:** saving, "צא לדרך", time including climbs and the elevation
  graph, all on the full route. Navigation on a loop must not announce
  arrival at the start; NavTracker counts arrival only after half the route.
- A route link or a cancel ends add mode, like any other mode
  (`ms.cancelModes`).

## Approaches

| | Approach | Trade-off | Decision |
|---|---|---|---|
| A | Add from the card: two taps as today, then "הוסף עוד נקודה" | The common case is unchanged; the route is seen after every point | **Chosen** |
| B | Tap all the points, then "סיימתי" | Simple for loops, but every route needs one more tap | Rejected |
| C | Automatic loop of a given length | Needs a new search algorithm | Not now |

## Non-goals

Moving or deleting a point in the middle, and an automatic loop.

## Left to the builder

Icons, exact copy for the far/no-connection messages (reuse planning's), and
how the length-so-far line looks.
