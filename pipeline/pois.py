#!/usr/bin/env python3
"""Extract points of interest (CLAUDE.md 6.3): at most 8 kinds.

Run:  python pipeline/pois.py INPUT.osm.pbf OUTDIR [--bbox W,S,E,N]
Writes OUTDIR/pois.geojson (newline-delimited features) with kind, name, ele.
Areas (for example a parking lot drawn as a polygon) become a point at the
average of their nodes.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

import osmium

# Must match POI_ORDER in src/legend.ts.
def poi_kind(tags) -> str | None:
    natural = tags.get("natural")
    tourism = tags.get("tourism")
    amenity = tags.get("amenity")
    historic = tags.get("historic")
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
    return None


def parse_ele(v: str | None) -> int | None:
    if not v:
        return None
    m = re.match(r"^\s*(-?\d+(?:\.\d+)?)\s*(m)?\s*$", v)
    return round(float(m.group(1))) if m else None


class Pois(osmium.SimpleHandler):
    def __init__(self, bbox, out) -> None:
        super().__init__()
        self.bbox = bbox
        self.out = out
        self.count = 0

    def inside(self, lon: float, lat: float) -> bool:
        if self.bbox is None:
            return True
        w, s, e, n = self.bbox
        return w <= lon <= e and s <= lat <= n

    def emit(self, kind: str, tags, lon: float, lat: float) -> None:
        if not self.inside(lon, lat):
            return
        props: dict = {"kind": kind}
        name = tags.get("name:he") or tags.get("name")
        if name:
            props["name"] = name
        if kind == "peak":
            ele = parse_ele(tags.get("ele"))
            if ele is not None:
                props["ele"] = ele
        # Private parking clutters the map and is of no use on a hike.
        if kind == "parking" and tags.get("access") in ("private", "no", "customers"):
            return
        feat = {"type": "Feature", "properties": props,
                "geometry": {"type": "Point", "coordinates": [round(lon, 6), round(lat, 6)]}}
        self.out.write(json.dumps(feat, ensure_ascii=False, separators=(",", ":")) + "\n")
        self.count += 1

    def node(self, n) -> None:
        kind = poi_kind(n.tags)
        if kind and n.location.valid():
            self.emit(kind, n.tags, n.lon, n.lat)

    def way(self, w) -> None:
        kind = poi_kind(w.tags)
        if not kind or kind in ("spring", "peak", "cave", "drinking_water"):
            return
        pts = [(n.lon, n.lat) for n in w.nodes if n.location.valid()]
        if not pts:
            return
        lon = sum(p[0] for p in pts) / len(pts)
        lat = sum(p[1] for p in pts) / len(pts)
        self.emit(kind, w.tags, lon, lat)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pbf")
    ap.add_argument("outdir")
    ap.add_argument("--bbox")
    a = ap.parse_args()
    bbox = tuple(float(v) for v in a.bbox.split(",")) if a.bbox else None
    out = Path(a.outdir)
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "pois.geojson", "w", encoding="utf-8") as f:
        h = Pois(bbox, f)
        h.apply_file(a.pbf, locations=True)
    print(json.dumps({"pois": h.count}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
