"""Which points of interest go on the map, and their texts. No osmium here,
so the rules can be tested anywhere: python -m unittest discover pipeline

The kinds must match POI_ORDER in src/legend.ts. The first eight came from
the first version; the landmarks after them were asked for by the family
(14 Dec 2026): a cemetery, a water tower or an antenna helps Grandpa find
his way.
"""
from __future__ import annotations

import re

HEBREW = re.compile(r"[֐-׿]")
QID = re.compile(r"^Q\d+$")
MAX_DESC = 280

# historic=memorial that is only a small sign or stone in the city.
SMALL_MEMORIALS = {"plaque", "stolperstein", "bench", "blue_plaque", "graffiti"}


def poi_kind(t) -> str | None:
    natural = t.get("natural")
    tourism = t.get("tourism")
    amenity = t.get("amenity")
    historic = t.get("historic")
    man_made = t.get("man_made")
    if natural == "spring":
        return "spring"
    if tourism == "viewpoint":
        return "viewpoint"
    if amenity == "drinking_water":
        return "drinking_water"
    if amenity == "parking":
        return "parking"
    if natural == "peak":
        return "peak"
    if natural == "cave_entrance":
        return "cave"
    if historic in ("archaeological_site", "ruins"):
        return "ruins"
    if tourism in ("camp_site", "picnic_site"):
        return "camp"
    # Landmarks.
    if historic == "tomb":
        return "tomb"
    if amenity == "grave_yard" or t.get("landuse") == "cemetery":
        return "cemetery"
    if historic in ("memorial", "monument"):
        return None if t.get("memorial") in SMALL_MEMORIALS else "memorial"
    if amenity == "place_of_worship":
        return "worship"
    if man_made == "water_tower":
        return "water_tower"
    if man_made in ("mast", "communications_tower") or (man_made == "tower" and t.get("tower:type") == "communication"):
        return "tower"
    if amenity == "fuel":
        return "fuel"
    if man_made in ("water_well", "cistern"):
        return "well"
    if t.get("waterway") == "waterfall":
        return "waterfall"
    if amenity == "shelter":
        return None if t.get("shelter_type") == "public_transport" else "shelter"
    return None


def shorten(text: str, limit: int = MAX_DESC) -> str:
    """At most `limit` characters, cut at a word, with "…" when cut."""
    text = " ".join(text.split())
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0].rstrip(" ,;:-–")
    return cut + "…"


def description(t) -> str | None:
    """The point's own description in OSM, only when it is in Hebrew."""
    for key in ("description:he", "description"):
        v = t.get(key)
        if v and HEBREW.search(v):
            return shorten(v)
    return None


def wiki_refs(t) -> tuple[str | None, str | None]:
    """(Hebrew Wikipedia title, Wikidata id) from the point's tags."""
    title = None
    wp = t.get("wikipedia") or ""
    if wp.startswith("he:") and len(wp) > 3:
        title = wp[3:].strip()
    qid = (t.get("wikidata") or "").split(";")[0].strip()
    return title, (qid if QID.match(qid) else None)
