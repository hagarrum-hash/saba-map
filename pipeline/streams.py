#!/usr/bin/env python3
"""Streams and rivers from OpenStreetMap, with their names (family request,
14 Dec 2026: "not enough streams"). The basemap has no streams below zoom 13;
these lines and names show from zoom 11.

Run:  python pipeline/streams.py INPUT.osm.pbf OUTDIR [--bbox W,S,E,N]
Writes OUTDIR/streams.geojson (newline-delimited lines) with kind
("stream" or "river") and name (Hebrew first).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


def stream_props(t) -> dict | None:
    """What to keep of a way: open streams and rivers, not drains, ditches or
    pipes under the ground."""
    ww = t.get("waterway")
    if ww not in ("stream", "wadi", "river"):
        return None
    if t.get("tunnel") in ("culvert", "yes") or t.get("location") == "underground":
        return None
    props: dict = {"kind": "river" if ww == "river" else "stream"}
    name = t.get("name:he") or t.get("name")
    if name:
        props["name"] = name
    return props


def main() -> int:
    import osmium  # here, so stream_props can be tested without it

    class Streams(osmium.SimpleHandler):
        def __init__(self, bbox, out) -> None:
            super().__init__()
            self.bbox = bbox
            self.out = out
            self.count = 0

        def way(self, w) -> None:
            props = stream_props(w.tags)
            if not props:
                return
            pts = [(round(n.lon, 6), round(n.lat, 6)) for n in w.nodes if n.location.valid()]
            if len(pts) < 2:
                return
            if self.bbox:
                west, south, east, north = self.bbox
                if not any(west <= x <= east and south <= y <= north for x, y in pts):
                    return
            feat = {"type": "Feature", "properties": props, "geometry": {"type": "LineString", "coordinates": pts}}
            self.out.write(json.dumps(feat, ensure_ascii=False, separators=(",", ":")) + "\n")
            self.count += 1

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pbf")
    ap.add_argument("outdir")
    ap.add_argument("--bbox")
    a = ap.parse_args()
    bbox = tuple(float(v) for v in a.bbox.split(",")) if a.bbox else None
    out = Path(a.outdir)
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "streams.geojson", "w", encoding="utf-8") as f:
        h = Streams(bbox, f)
        h.apply_file(a.pbf, locations=True)
    print(json.dumps({"streams": h.count}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
