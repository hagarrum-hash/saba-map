#!/usr/bin/env python3
"""Named places for search (the route assistant): towns, springs, peaks,
viewpoints, reserves, ruins and so on.

Run:  python pipeline/places.py INPUT.osm.pbf OUTDIR [--bbox W,S,E,N]
Writes OUTDIR/places-index.json: [[name, kind, lon, lat, name_en], ...]
(a compact list of arrays). Areas become the average of their nodes.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import osmium


def place_kind(t) -> str | None:
    place = t.get("place")
    if place in ("city", "town"):
        return "town"
    if place in ("village", "hamlet", "isolated_dwelling"):
        return "village"
    if place in ("suburb", "neighbourhood", "locality"):
        return "locality"
    natural = t.get("natural")
    if natural in ("peak", "hill"):
        return "peak"
    if natural == "spring":
        return "spring"
    if natural == "cave_entrance":
        return "cave"
    if natural in ("water", "wetland") or t.get("water"):
        return "water"
    if natural in ("cliff", "valley", "ridge", "saddle"):
        return "landform"
    if t.get("waterway") == "waterfall":
        return "waterfall"
    if t.get("waterway") in ("river", "stream", "wadi"):
        return "stream"
    tourism = t.get("tourism")
    if tourism == "viewpoint":
        return "viewpoint"
    if tourism in ("camp_site", "picnic_site"):
        return "camp"
    if tourism == "attraction":
        return "attraction"
    if t.get("historic") in ("archaeological_site", "ruins", "monument", "memorial", "castle", "fort"):
        return "ruins"
    if t.get("leisure") in ("nature_reserve", "park") or t.get("boundary") in ("protected_area", "national_park"):
        return "reserve"
    if t.get("amenity") == "parking":
        return "parking"
    if t.get("amenity") == "drinking_water":
        return "drinking_water"
    return None


class Places(osmium.SimpleHandler):
    def __init__(self, bbox) -> None:
        super().__init__()
        self.bbox = bbox
        self.items: dict[tuple[str, str], list] = {}

    def add(self, t, lon: float, lat: float) -> None:
        name = t.get("name:he") or t.get("name")
        if not name:
            return
        kind = place_kind(t)
        if not kind:
            return
        if self.bbox:
            w, s, e, n = self.bbox
            if not (w <= lon <= e and s <= lat <= n):
                return
        key = (name, kind)
        if key in self.items and kind == "stream":
            return  # a stream is many ways: keep the first piece only
        self.items[key] = [name, kind, round(lon, 5), round(lat, 5), t.get("name:en") or ""]

    def node(self, n) -> None:
        if n.location.valid() and n.tags:
            self.add(n.tags, n.lon, n.lat)

    def way(self, w) -> None:
        if not w.tags or not (w.tags.get("name:he") or w.tags.get("name")):
            return
        pts = [(n.lon, n.lat) for n in w.nodes if n.location.valid()]
        if not pts:
            return
        if w.tags.get("waterway"):
            lon, lat = pts[len(pts) // 2]
        else:
            lon = sum(p[0] for p in pts) / len(pts)
            lat = sum(p[1] for p in pts) / len(pts)
        self.add(w.tags, lon, lat)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pbf")
    ap.add_argument("outdir")
    ap.add_argument("--bbox")
    a = ap.parse_args()
    bbox = tuple(float(v) for v in a.bbox.split(",")) if a.bbox else None
    h = Places(bbox)
    h.apply_file(a.pbf, locations=True, idx="flex_mem")
    out = Path(a.outdir)
    out.mkdir(parents=True, exist_ok=True)
    items = sorted(h.items.values(), key=lambda r: (r[1], r[0]))
    with open(out / "places-index.json", "w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, separators=(",", ":"))
    print(json.dumps({"places": len(items), "mb": round((out / "places-index.json").stat().st_size / 1048576, 2)}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
