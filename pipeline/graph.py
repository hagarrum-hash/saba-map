#!/usr/bin/env python3
"""Build the walking network for route planning (next version, DECISIONS.md).

Run:  python pipeline/graph.py INPUT.osm.pbf OUTDIR [--bbox W,S,E,N]

Writes OUTDIR/routing.bin: a gzip-compressed little-endian binary graph that
src/routing/graph.ts reads. Junctions are graph nodes; the ways between them
are edges with their full length (computed before simplifying the drawn line)
and a cost class that makes marked trails preferred.

Layout (all little-endian), after gunzip:
  char[4]  magic "SBGR"     uint32 version (1)
  uint32   nodes            uint32 edges            uint32 geometry points
  int32[n] node lon (1e-6°) int32[n] node lat (1e-6°)
  uint32[e] edge a          uint32[e] edge b
  float32[e] edge length (m)
  uint32[e] geometry start  uint32[e] geometry count (interior points only)
  uint8[e]  edge class      (padded to 4 bytes)
  int32[2g] geometry lon,lat pairs (1e-6°)
"""
from __future__ import annotations

import argparse
import array
import gzip
import json
import math
import struct
import sys
from pathlib import Path

import osmium

from trails import RelationPass, haversine_m, resolve_ways

# Cost classes: the router multiplies length by COST_FACTORS[class] (keep in
# sync with src/routing/graph.ts).
MARKED, PATH, MINOR, ROAD, BIG_ROAD = 0, 1, 2, 3, 4

PATH_TYPES = {"path", "footway", "track", "bridleway", "steps"}
MINOR_TYPES = {"unclassified", "residential", "service", "living_street", "pedestrian", "cycleway"}
ROAD_TYPES = {"tertiary", "tertiary_link"}
# Main roads are kept only so paths on both sides connect (crossings); their
# high cost keeps routes from walking along them. Motorways and trunk roads
# stay out.
BIG_ROAD_TYPES = {"secondary", "secondary_link", "primary", "primary_link"}
SKIP_SERVICE = {"parking_aisle", "driveway", "drive-through"}

SIMPLIFY_M = 2.0  # drawn line may deviate this much; lengths use full detail


def way_class(tags, marked: bool) -> int | None:
    hw = tags.get("highway")
    if hw is None:
        return None
    if hw == "service" and tags.get("service") in SKIP_SERVICE:
        return None
    if tags.get("access") in ("private", "no") and hw not in ("track", "path"):
        return None
    if tags.get("foot") == "no":
        return None
    if hw in PATH_TYPES:
        return MARKED if marked else PATH
    if hw in MINOR_TYPES:
        return MARKED if marked else MINOR
    if hw in ROAD_TYPES:
        return ROAD
    if hw in BIG_ROAD_TYPES:
        return BIG_ROAD
    return None


def simplify(points: list[tuple[int, int]], tol_m: float) -> list[tuple[int, int]]:
    """Douglas-Peucker on 1e-6° integer points, with a local metric scale."""
    if len(points) < 3:
        return points
    lat0 = points[0][1] / 1e6
    kx = 0.111320 * math.cos(math.radians(lat0))  # metres per 1e-6° lon
    ky = 0.110574                                  # metres per 1e-6° lat
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        i, j = stack.pop()
        ax, ay = points[i][0] * kx, points[i][1] * ky
        bx, by = points[j][0] * kx, points[j][1] * ky
        dx, dy = bx - ax, by - ay
        den = math.hypot(dx, dy)
        best, best_k = -1.0, -1
        for k in range(i + 1, j):
            px, py = points[k][0] * kx, points[k][1] * ky
            d = (abs(dy * px - dx * py + bx * ay - by * ax) / den) if den > 0 else math.hypot(px - ax, py - ay)
            if d > best:
                best, best_k = d, k
        if best > tol_m:
            keep[best_k] = True
            stack.append((i, best_k))
            stack.append((best_k, j))
    return [p for p, k in zip(points, keep) if k]


class WayCollector(osmium.SimpleHandler):
    def __init__(self, marked: set[int], bbox) -> None:
        super().__init__()
        self.marked = marked
        self.bbox = bbox
        self.ways: list[tuple[array.array, array.array, int]] = []  # node ids, coords, class
        self.use = {}  # node id -> number of way references

    def way(self, w) -> None:
        cls = way_class(w.tags, w.id in self.marked)
        if cls is None:
            return
        ids = array.array("q")
        xy = array.array("i")
        for n in w.nodes:
            if not n.location.valid():
                continue
            ids.append(n.ref)
            xy.append(round(n.lon * 1e6))
            xy.append(round(n.lat * 1e6))
        if len(ids) < 2:
            return
        if self.bbox:
            w_, s_, e_, n_ = self.bbox
            if not any(w_ * 1e6 <= xy[2 * i] <= e_ * 1e6 and s_ * 1e6 <= xy[2 * i + 1] <= n_ * 1e6
                       for i in range(len(ids))):
                return
        self.ways.append((ids, xy, cls))
        use = self.use
        for k, nid in enumerate(ids):
            # endpoints always become graph nodes
            bump = 2 if k in (0, len(ids) - 1) else 1
            use[nid] = use.get(nid, 0) + bump


def build(pbf: str, outdir: Path, bbox) -> dict:
    rp = RelationPass()
    rp.apply_file(pbf)
    marked: set[int] = set()
    for rid in rp.rels:
        marked.update(resolve_ways(rid, rp.rels))

    wc = WayCollector(marked, bbox)
    wc.apply_file(pbf, locations=True, idx="flex_mem")

    node_index: dict[int, int] = {}
    node_lon = array.array("i")
    node_lat = array.array("i")

    def node_of(nid: int, x: int, y: int) -> int:
        idx = node_index.get(nid)
        if idx is None:
            idx = len(node_lon)
            node_index[nid] = idx
            node_lon.append(x)
            node_lat.append(y)
        return idx

    ea = array.array("I")
    eb = array.array("I")
    elen = array.array("f")
    gstart = array.array("I")
    gcount = array.array("I")
    ecls = array.array("B")
    geom = array.array("i")
    total_m = 0.0

    for ids, xy, cls in wc.ways:
        start = 0
        n = len(ids)
        for k in range(1, n):
            if wc.use[ids[k]] < 2 and k != n - 1:
                continue
            pts = [(xy[2 * i], xy[2 * i + 1]) for i in range(start, k + 1)]
            length = sum(haversine_m((pts[i][0] / 1e6, pts[i][1] / 1e6),
                                     (pts[i + 1][0] / 1e6, pts[i + 1][1] / 1e6))
                         for i in range(len(pts) - 1))
            a = node_of(ids[start], *pts[0])
            b = node_of(ids[k], *pts[-1])
            if a != b or length > 0:
                drawn = simplify(pts, SIMPLIFY_M)
                interior = drawn[1:-1]
                ea.append(a)
                eb.append(b)
                elen.append(length)
                gstart.append(len(geom) // 2)
                gcount.append(len(interior))
                ecls.append(cls)
                for x, y in interior:
                    geom.append(x)
                    geom.append(y)
                total_m += length
            start = k

    while len(ecls) % 4:
        ecls.append(255)  # padding (never read: index < edges)

    header = b"SBGR" + struct.pack("<IIII", 1, len(node_lon), len(ea), len(geom) // 2)
    for arr in (node_lon, node_lat, ea, eb, elen, gstart, gcount, ecls, geom):
        if sys.byteorder != "little":
            arr.byteswap()
    raw = b"".join([header, node_lon.tobytes(), node_lat.tobytes(), ea.tobytes(), eb.tobytes(),
                    elen.tobytes(), gstart.tobytes(), gcount.tobytes(), ecls.tobytes(), geom.tobytes()])
    outdir.mkdir(parents=True, exist_ok=True)
    with gzip.open(outdir / "routing.bin", "wb", compresslevel=9) as f:
        f.write(raw)
    return {
        "nodes": len(node_lon), "edges": len(ea), "geometry_points": len(geom) // 2,
        "km": round(total_m / 1000), "raw_mb": round(len(raw) / 1048576, 1),
        "file_mb": round((outdir / "routing.bin").stat().st_size / 1048576, 1),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pbf")
    ap.add_argument("outdir")
    ap.add_argument("--bbox")
    a = ap.parse_args()
    bbox = tuple(float(v) for v in a.bbox.split(",")) if a.bbox else None
    print(json.dumps(build(a.pbf, Path(a.outdir), bbox)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
