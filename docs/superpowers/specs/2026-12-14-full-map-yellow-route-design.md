# A full-screen route, navigation at the bottom, a yellow route

Date: 2026-12-14. Status: approved by the family (with one change, included).

## Intent

The buttons, the legend and the zoom buttons get in Grandpa's way when he
looks at a route or navigates. He has trouble telling red and pink from
green, so the pink route is hard to see.

## Design

1. **A yellow route.** Every route (planned, saved, navigated) is bright
   yellow (`#FFE500`) with a thick black outline. It is drawn above the
   trails and is wider than them, so it can't be taken for a yellow-marked
   trail. The legend ("המסלול שלי") matches.
2. **Full screen after planning.**
   - Every route card gets "הצג במסך מלא". The card closes and the route
     fits the map.
   - The zoom buttons, the legend and the main buttons are hidden. The top
     bar (חירום, scale, north) stays.
   - A narrow bottom bar holds:
     - "צא לדרך";
     - "חזרה": back to the same card;
     - "תפריט": the regular screen with all its buttons; the route stays
       drawn.
   - One finger moves the map, two fingers zoom.
3. **Navigation at the bottom.**
   - The navigation panel ("נשארו…", "הלכת…", "סיים", and the off-route
     alert above them) moves to a narrow bar at the bottom.
   - The zoom buttons, the legend and the main buttons are hidden.
   - A "כפתורים" toggle shows only "קרוב"/"רחוק" and "איפה אני?". No
     planning during a walk, so no second navigation by mistake.
4. A route link while in full screen ends it, like any other mode
   (`ms.cancelModes`).

## Approaches

| | Approach | Decision |
|---|---|---|
| A | The full-screen button on the card, and a narrow bottom bar | **Chosen** |
| B | A full-screen toggle on the main screen | Rejected: the family asked for it after planning |

What the bars and navigation show was decided with the family: the
navigation bar at the bottom; full screen gets "תפריט"; navigation gets
only zoom and "איפה אני?".

## Non-goals

Gestures other than MapLibre's defaults (rotation stays off), and moving
the emergency button.
