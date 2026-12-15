#!/usr/bin/env python3
"""Extract marked hiking trails from an OpenStreetMap PBF file.

Two passes over the file (CLAUDE.md section 6.2):
  1. relations: every type=route + route=hiking (and hiking super-routes),
     with their tags and member ways.
  2. ways with locations: a LineString for every way that belongs to one.

Outputs:
  trails.geojson     one feature per way (newline-delimited GeoJSON features)
  trails-index.json  one record per trail (relation), with a length computed
                     from the full geometry, never from an OSM tag.

Run:  python pipeline/trails.py INPUT.osm.pbf OUTDIR [--bbox W,S,E,N]
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import osmium

# Israel National Trail relation (WikiProject Israel).
INT_RELATION_ID = 282071

# Same radius Turf uses (earthRadius in @turf/helpers), so lengths computed
# here match lengths computed in the app.
EARTH_RADIUS_M = 6371008.8

# Order used when a way carries more than one colour. Must list every key of
# TRAIL_COLORS in src/legend.ts except "other".
PALETTE = ["red", "blue", "green", "black", "purple", "orange", "yellow"]

_ALIASES = {
    "#ff0000": "red", "#f00": "red", "darkred": "red", "crimson": "red",
    "#0000ff": "blue", "#00f": "blue", "darkblue": "blue", "navy": "blue",
    "lightblue": "blue", "#008000": "green", "#00ff00": "green",
    "#0f0": "green", "darkgreen": "green", "lime": "green",
    "#000000": "black", "#000": "black",
    "#800080": "purple", "violet": "purple", "magenta": "purple",
    "#ffa500": "orange", "#ff8000": "orange", "darkorange": "orange",
    "#ffff00": "yellow", "#ff0": "yellow", "gold": "yellow",
}


def norm_color(value: str | None) -> str | None:
    """Map an OSM colour value to a palette name, 'other', or None if empty."""
    if not value:
        return None
    v = value.strip().lower()
    if not v:
        return None
    v = _ALIASES.get(v, v)
    return v if v in PALETTE else "other"


def osmc_color(symbol: str | None) -> str | None:
    """First field of osmc:symbol is the way colour: 'red:white:red_stripe' -> red."""
    if not symbol:
        return None
    return norm_color(symbol.split(":", 1)[0])


def relation_color(tags: dict[str, str]) -> str | None:
    """Priority: osmc:symbol first colour, then the relation's colour tag."""
    return osmc_color(tags.get("osmc:symbol")) or norm_color(tags.get("colour"))


def haversine_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    lon1, lat1 = map(math.radians, a)
    lon2, lat2 = map(math.radians, b)
    h = (math.sin((lat2 - lat1) / 2) ** 2
         + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2)
    return 2 * EARTH_RADIUS_M * math.atan2(math.sqrt(h), math.sqrt(1 - h))


def line_length_m(coords: list[tuple[float, float]]) -> float:
    return sum(haversine_m(coords[i], coords[i + 1]) for i in range(len(coords) - 1))


def sort_colors(colors: set[str]) -> list[str]:
    order = {c: i for i, c in enumerate(PALETTE + ["other"])}
    return sorted(colors, key=lambda c: order.get(c, 99))


MAX_LANES = 3


def lane_props(colors: list[str], is_int: bool) -> dict:
    """Parallel lanes for a way shared by several trails (CLAUDE.md 8.3).

    Each colour and the Israel Trail pattern get a lane, at most MAX_LANES.
    o1..o3 / oi are line-offset multipliers in lane widths, centred on the
    way: 1 lane -> 0; 2 lanes -> -0.5, 0.5; 3 lanes -> -1, 0, 1.
    The map style (src/mapStyle.ts) multiplies them by the lane width.
    """
    keep = MAX_LANES - 1 if is_int else MAX_LANES
    lanes: list[str] = colors[:keep] + (["int"] if is_int else [])
    n = len(lanes)
    offsets = [i - (n - 1) / 2 for i in range(n)]
    props: dict = {"lanes": n, "c1": "", "c2": "", "c3": "",
                   "o1": 0, "o2": 0, "o3": 0, "oi": 0}
    for i, (lane, off) in enumerate(zip(lanes, offsets)):
        if lane == "int":
            props["oi"] = off
        else:
            props[f"c{i + 1}"] = lane
            props[f"o{i + 1}"] = off
    return props


def display_name(tags: dict[str, str]) -> str:
    return tags.get("name:he") or tags.get("name") or tags.get("name:en") or ""


class RelationPass(osmium.SimpleHandler):
    def __init__(self) -> None:
        super().__init__()
        self.rels: dict[int, dict] = {}

    def relation(self, r) -> None:
        t = r.tags
        rtype = t.get("type")
        if rtype not in ("route", "superroute") or t.get("route") != "hiking":
            return
        self.rels[r.id] = {
            "tags": {k: t.get(k) for k in (
                "network", "osmc:symbol", "colour", "name", "name:he",
                "name:en", "ref", "wikipedia", "wikidata", "description",
                "description:he") if t.get(k)},
            "ways": [m.ref for m in r.members if m.type == "w"],
            "children": [m.ref for m in r.members if m.type == "r"],
        }


class WayPass(osmium.SimpleHandler):
    def __init__(self, wanted: set[int]) -> None:
        super().__init__()
        self.wanted = wanted
        self.ways: dict[int, dict] = {}

    def way(self, w) -> None:
        if w.id not in self.wanted:
            return
        coords = []
        for n in w.nodes:
            if n.location.valid():
                coords.append((round(n.lon, 7), round(n.lat, 7)))
        if len(coords) < 2:
            return
        self.ways[w.id] = {"coords": coords, "colour": w.tags.get("colour")}


def resolve_ways(rid: int, rels: dict[int, dict], seen: set[int] | None = None) -> list[int]:
    """All way ids of a relation, including ways of child route relations."""
    seen = seen if seen is not None else set()
    if rid in seen or rid not in rels:
        return []
    seen.add(rid)
    out = list(rels[rid]["ways"])
    for child in rels[rid]["children"]:
        out.extend(resolve_ways(child, rels, seen))
    return out


def is_int_relation(rid: int, rel: dict) -> bool:
    return rid == INT_RELATION_ID or rel["tags"].get("network") == "nwn"


def build(pbf: str, outdir: Path, bbox: tuple[float, float, float, float] | None) -> dict:
    rp = RelationPass()
    rp.apply_file(pbf)
    rels = rp.rels

    # Which relations each way belongs to (directly or through a super-route).
    way_rels: dict[int, set[int]] = {}
    rel_ways: dict[int, list[int]] = {}
    for rid in rels:
        ways = resolve_ways(rid, rels)
        rel_ways[rid] = ways
        for wid in ways:
            way_rels.setdefault(wid, set()).add(rid)

    # Super-routes inherit nothing special except INT status: a child of the
    # INT relation is part of the INT.
    int_rels = {rid for rid, r in rels.items() if is_int_relation(rid, r)}
    for rid in list(int_rels):
        for child in rels[rid]["children"]:
            int_rels.add(child)

    wp = WayPass(set(way_rels))
    wp.apply_file(pbf, locations=True)
    ways = wp.ways

    def in_bbox(coords) -> bool:
        if bbox is None:
            return True
        w, s, e, n = bbox
        return any(w <= x <= e and s <= y <= n for x, y in coords)

    outdir.mkdir(parents=True, exist_ok=True)
    n_features = 0
    kept_rels: set[int] = set()
    with open(outdir / "trails.geojson", "w", encoding="utf-8") as f:
        for wid, way in ways.items():
            if not in_bbox(way["coords"]):
                continue
            rids = way_rels[wid]
            is_int = any(r in int_rels for r in rids)
            colors: set[str] = set()
            names: list[str] = []
            for rid in sorted(rids):
                rel = rels[rid]
                if rid in int_rels:
                    continue  # INT has its own pattern, not a single colour
                c = relation_color(rel["tags"])
                if c:
                    colors.add(c)
                nm = display_name(rel["tags"])
                if nm and nm not in names:
                    names.append(nm)
            if not colors and not is_int:
                for part in (way["colour"] or "").split(";"):
                    c = norm_color(part)
                    if c:
                        colors.add(c)
            if not colors and not is_int:
                colors.add("other")
            if is_int:
                names.insert(0, "שביל ישראל")
            ordered = sort_colors(colors)
            props = {
                "colors": ";".join(ordered),
                "is_int": 1 if is_int else 0,
                "names": " / ".join(names),
                "rels": "," + ",".join(str(r) for r in sorted(rids)) + ",",
                **lane_props(ordered, is_int),
            }
            kept_rels.update(rids)
            feat = {
                "type": "Feature",
                "id": wid,
                "properties": props,
                "geometry": {"type": "LineString", "coordinates": way["coords"]},
            }
            f.write(json.dumps(feat, ensure_ascii=False, separators=(",", ":")) + "\n")
            n_features += 1

    parent: dict[int, int] = {}
    for rid, rel in rels.items():
        for child in rel["children"]:
            parent.setdefault(child, rid)

    index = []
    for rid in sorted(kept_rels):
        rel = rels[rid]
        member = [w for w in dict.fromkeys(rel_ways[rid]) if w in ways]
        if not member:
            continue
        length_m = sum(line_length_m(ways[w]["coords"]) for w in member)
        xs = [x for w in member for x, _ in ways[w]["coords"]]
        ys = [y for w in member for _, y in ways[w]["coords"]]
        is_int = rid in int_rels
        index.append({
            "id": rid,
            "name": display_name(rel["tags"]) or ("שביל ישראל" if is_int else ""),
            "name_en": rel["tags"].get("name:en", ""),
            "color": "" if is_int else (relation_color(rel["tags"]) or ""),
            "is_int": 1 if is_int else 0,
            "ref": rel["tags"].get("ref", ""),
            "network": rel["tags"].get("network", ""),
            "bbox": [round(min(xs), 6), round(min(ys), 6), round(max(xs), 6), round(max(ys), 6)],
            "length_km": round(length_m / 1000, 3),
            **({"parent": parent[rid]} if rid in parent else {}),
        })
    with open(outdir / "trails-index.json", "w", encoding="utf-8") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"))

    return {"relations": len(rels), "features": n_features, "trails": len(index)}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pbf")
    ap.add_argument("outdir")
    ap.add_argument("--bbox", help="W,S,E,N: keep only ways that enter this box")
    a = ap.parse_args()
    bbox = tuple(float(v) for v in a.bbox.split(",")) if a.bbox else None
    stats = build(a.pbf, Path(a.outdir), bbox)  # type: ignore[arg-type]
    print(json.dumps(stats))
    return 0


if __name__ == "__main__":
    sys.exit(main())
