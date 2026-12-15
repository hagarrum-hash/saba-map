#!/usr/bin/env python3
"""Ready hikes (family request, 14 Dec 2026): named OSM hiking routes of
2–20 km, each joined into one line, with a text from OSM or Hebrew Wikipedia.

Run:  python pipeline/hikes.py INPUT.osm.pbf OUTDIR [--bbox W,S,E,N]
Writes OUTDIR/hikes.json:
  [{"id", "name", "color", "km", "loop", "text", "source", ["article"], "line": [[lon, lat], ...]}]
"source" is "osm", "wiki" (Hebrew Wikipedia, CC BY-SA; "article" is its title) or "".
Super-routes and the Israel National Trail are left out: not a day's walk.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from hikes_geom import simplify, stitch
from poi_kinds import description, wiki_refs

MIN_KM, MAX_KM = 2.0, 20.0
# A route whose ways do not join into one line (gaps, branches) is kept only
# when the joined piece is most of it.
MIN_JOINED = 0.7
LOOP_M = 80


def main() -> int:
    from trails import (RelationPass, WayPass, display_name, haversine_m, is_int_relation,
                        line_length_m, relation_color, resolve_ways)
    import wiki

    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pbf")
    ap.add_argument("outdir")
    ap.add_argument("--bbox")
    a = ap.parse_args()
    bbox = tuple(float(v) for v in a.bbox.split(",")) if a.bbox else None

    rp = RelationPass()
    rp.apply_file(a.pbf)
    rels = rp.rels
    cand: dict[int, list[int]] = {}
    for rid, r in rels.items():
        if r["children"] or is_int_relation(rid, r) or not display_name(r["tags"]):
            continue
        cand[rid] = list(dict.fromkeys(resolve_ways(rid, rels)))
    wp = WayPass({w for ws in cand.values() for w in ws})
    wp.apply_file(a.pbf, locations=True)

    hikes = []
    for rid, wids in cand.items():
        lines = [wp.ways[w]["coords"] for w in wids if w in wp.ways]
        if not lines:
            continue
        total = sum(line_length_m(x) for x in lines)
        line = stitch(lines)
        if not line:
            continue
        m = line_length_m(line)
        if not (MIN_KM * 1000 <= m <= MAX_KM * 1000) or m < MIN_JOINED * total:
            continue
        if bbox:
            w, s, e, n = bbox
            if not any(w <= x <= e and s <= y <= n for x, y in line):
                continue
        tags = rels[rid]["tags"]
        title, qid = wiki_refs(tags)
        hikes.append({
            "id": rid, "name": display_name(tags), "color": relation_color(tags) or "",
            "km": round(m / 1000, 2), "loop": haversine_m(line[0], line[-1]) <= LOOP_M,
            "text": description(tags) or "", "source": "", "_wp": title, "_wd": qid,
            "line": [[round(x, 5), round(y, 5)] for x, y in simplify(line, 8)],
        })

    by_qid, texts = {}, {}
    try:
        by_qid = wiki.titles_for(sorted({h["_wd"] for h in hikes if h["_wd"] and not h["_wp"]}))
        texts = wiki.extracts(sorted({h["_wp"] for h in hikes if h["_wp"]} | set(by_qid.values())))
    except Exception as e:  # noqa: BLE001
        print(f"WARNING: Wikipedia unreachable, hikes without its texts: {e}", file=sys.stderr)
    for h in hikes:
        title = h.pop("_wp") or by_qid.get(h.pop("_wd", None) or "")
        h.pop("_wd", None)
        if h["text"]:
            h["source"] = "osm"
        elif title and texts.get(title):
            h["text"], h["source"], h["article"] = texts[title], "wiki", title

    out = Path(a.outdir) / "hikes.json"
    out.write_text(json.dumps(hikes, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(json.dumps({"hikes": len(hikes), "with_text": sum(1 for h in hikes if h["text"]),
                      "kb": round(out.stat().st_size / 1024)}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
