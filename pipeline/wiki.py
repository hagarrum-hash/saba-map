#!/usr/bin/env python3
"""Descriptions from Hebrew Wikipedia, and places from Wikidata, for the
points pois.py found (family request, 14 Dec 2026).

Run:  python pipeline/wiki.py WORK/pois.geojson OUTDIR [--bbox W,S,E,N]

Rewrites WORK/pois.geojson: each named point gets "i", its row in
OUTDIR/pois-index.json, which is [[name, kind, lon, lat, text, source], ...]
with source "osm" (OpenStreetMap), "wiki" (Hebrew Wikipedia, CC BY-SA) or "".
Wikidata places with a Hebrew article are added when no point is within
150 m and some point is within 3 km (so nothing across a border).

Downloaded once, here; the phone never goes online for them. If Wikipedia
cannot be reached the build goes on without its texts.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from poi_kinds import shorten

# A generic client name: no personal or project details go to Wikimedia.
UA = "saba-map-build/1.0 (offline hiking map; data build script)"
SPARQL = "https://query.wikidata.org/sparql"
WD_API = "https://www.wikidata.org/w/api.php"
HE_API = "https://he.wikipedia.org/w/api.php"

NEAR_M = 150
INSIDE_M = 3000
MAX_TEXT = 300

# Wikidata classes ("instance of") that are points on a hiking map.
CLASS_KIND = {
    "Q124714": "spring", "Q839954": "ruins", "Q109607": "ruins",
    "Q8502": "peak", "Q54050": "peak", "Q35509": "cave", "Q34038": "waterfall",
    "Q39614": "cemetery", "Q381885": "tomb", "Q34627": "worship", "Q16970": "worship",
    "Q32815": "worship", "Q4989906": "memorial", "Q5003624": "memorial", "Q6017969": "viewpoint",
}

BRACKETS = re.compile(r"\s*\((?:[^()]*(?:בערבית|באנגלית|ביוונית|בלטינית|[A-Za-z])[^()]*)\)")
SENTENCE_END = re.compile(r"(?<=[.!?])\s+")


def clean_extract(text: str | None) -> str | None:
    """The first sentences of an article, at most MAX_TEXT characters, without
    brackets of names in other languages."""
    if not text or not text.strip():
        return None
    t = BRACKETS.sub("", " ".join(text.split()))
    out = ""
    for s in SENTENCE_END.split(t):
        if len(out) + len(s) + 1 > MAX_TEXT:
            break
        out = f"{out} {s}".strip()
    # A first sentence longer than MAX_TEXT: shortened, not dropped.
    return out or shorten(t, MAX_TEXT) or None


def dist_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    k = math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * k, a[1] - b[1]) * 111_320


class Grid:
    """Points in ~1 km cells, to find neighbours fast."""

    def __init__(self, feats):
        self.cells: dict[tuple[int, int], list] = {}
        for f in feats:
            lon, lat = f["geometry"]["coordinates"]
            self.cells.setdefault((int(lon * 100), int(lat * 100)), []).append(f)

    def near(self, lon: float, lat: float, r_m: float):
        n = int(r_m / 1000) + 1
        cx, cy = int(lon * 100), int(lat * 100)
        for dx in range(-n, n + 1):
            for dy in range(-n, n + 1):
                for f in self.cells.get((cx + dx, cy + dy), []):
                    if dist_m((lon, lat), tuple(f["geometry"]["coordinates"])) <= r_m:
                        yield f


def attach(feats: list, texts: dict, titles_by_qid: dict, extras: list) -> list:
    """Give each point its text (OSM first, then Wikipedia) and add the
    Wikidata places. Returns all points; drops the wp/wd helper fields and
    keeps "title", the article a Wikipedia text came from (for the credit)."""
    linked_qids, linked_titles = set(), set()
    for f in feats:
        p = f["properties"]
        wp, wd = p.pop("wp", None), p.pop("wd", None)
        title = wp or titles_by_qid.get(wd or "")
        if wd:
            linked_qids.add(wd)
        if title:
            linked_titles.add(title)
        if p.get("desc"):
            p["src"] = "osm"
        elif title and texts.get(title):
            p.update(desc=texts[title], src="wiki", title=title)
    grid = Grid(feats)
    added = []
    for e in extras:
        # A place OSM already links to (often 150+ m off: an area's middle).
        if e.get("qid") in linked_qids or e["title"] in linked_titles:
            continue
        text = texts.get(e["title"])
        here = (e["lon"], e["lat"])
        # The same place in OSM: the same name, else the same kind, nearest first.
        same = sorted((f for f in grid.near(e["lon"], e["lat"], NEAR_M)
                       if f["properties"].get("name") == e["name"] or f["properties"].get("kind") == e["kind"]),
                      key=lambda f: (f["properties"].get("name") != e["name"],
                                     dist_m(here, tuple(f["geometry"]["coordinates"]))))
        if same:
            p = same[0]["properties"]
            if text and not p.get("desc"):
                p.update(desc=text, src="wiki", title=e["title"])
                if p.get("kind") == e["kind"]:
                    p.setdefault("name", e["name"])
            continue
        if not any(True for _ in grid.near(e["lon"], e["lat"], INSIDE_M)):
            continue
        props = {"kind": e["kind"], "name": e["name"]}
        if text:
            props.update(desc=text, src="wiki", title=e["title"])
        added.append({"type": "Feature", "properties": props,
                      "geometry": {"type": "Point", "coordinates": [round(e["lon"], 6), round(e["lat"], 6)]}})
    return feats + added


def build_index(feats: list) -> list:
    """Rows for named points; each gets "i". Texts live in the index only."""
    rows = []
    for f in feats:
        p = f["properties"]
        desc, src, title = p.pop("desc", ""), p.pop("src", ""), p.pop("title", "")
        if not p.get("name"):
            continue
        p["i"] = len(rows)
        lon, lat = f["geometry"]["coordinates"]
        rows.append([p["name"], p["kind"], lon, lat, desc, src, title])
    return rows


# --- network (build time only) ---------------------------------------------

def get_json(url: str, params: dict, tries: int = 5) -> dict:
    """GET with retries. "Too many requests" (429) waits as long as the
    server asks (Retry-After), at least 30 s: the first build lost texts to it."""
    q = urllib.parse.urlencode(params)
    for i in range(tries):
        try:
            req = urllib.request.Request(f"{url}?{q}", headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                raise
            wait = 5 * (i + 1)
            if getattr(e, "code", None) == 429:
                try:
                    wait = max(30, int(e.headers.get("Retry-After", "0")))  # type: ignore[union-attr]
                except (TypeError, ValueError):
                    wait = 30
            print(f"retry in {wait}s {url}: {e}", file=sys.stderr)
            time.sleep(wait)
    return {}


def titles_for(qids: list[str]) -> dict:
    out = {}
    for i in range(0, len(qids), 50):
        try:
            d = get_json(WD_API, {"action": "wbgetentities", "ids": "|".join(qids[i:i + 50]), "props": "sitelinks",
                                  "sitefilter": "hewiki", "format": "json"})
        except Exception as e:  # noqa: BLE001
            print(f"WARNING: Wikidata titles {i}: {e}", file=sys.stderr)
            continue
        for qid, ent in d.get("entities", {}).items():
            t = ent.get("sitelinks", {}).get("hewiki", {}).get("title")
            if t:
                out[qid] = t
        time.sleep(1)
    return out


def wikidata_places(bbox) -> list:
    w, s, e, n = bbox
    values = " ".join(f"wd:{q}" for q in CLASS_KIND)
    query = f"""SELECT ?item ?cls ?coord ?title WHERE {{
  SERVICE wikibase:box {{ ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point({w} {s})"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point({e} {n})"^^geo:wktLiteral . }}
  VALUES ?cls {{ {values} }}
  ?item wdt:P31 ?cls .
  ?article schema:about ?item ; schema:isPartOf <https://he.wikipedia.org/> ; schema:name ?title .
}}"""
    d = get_json(SPARQL, {"query": query, "format": "json"})
    out, seen = [], set()
    for b in d.get("results", {}).get("bindings", []):
        m = re.match(r"Point\(([-\d.]+) ([-\d.]+)\)", b["coord"]["value"])
        qid = b["item"]["value"].rsplit("/", 1)[-1]
        if not m or qid in seen:
            continue
        seen.add(qid)
        title = b["title"]["value"]
        out.append({"kind": CLASS_KIND[b["cls"]["value"].rsplit("/", 1)[-1]], "lon": float(m.group(1)),
                    "lat": float(m.group(2)), "name": re.sub(r"\s*\(.*\)$", "", title), "title": title, "qid": qid})
    return out


def texts_from_query(q: dict, requested: list[str]) -> dict:
    """{requested title: text} from one extracts answer. Several requested
    titles (spellings, redirects) may lead to the same page: each gets it."""
    norm = {n["from"]: n["to"] for n in q.get("normalized", [])}
    redir = {r["from"]: r["to"] for r in q.get("redirects", [])}
    pages = {p.get("title"): clean_extract(p.get("extract")) for p in q.get("pages", [])}
    out = {}
    for t in requested:
        final = norm.get(t, t)
        final = redir.get(final, final)
        if pages.get(final):
            out[t] = pages[final]
    return out


def extracts(titles: list[str]) -> dict:
    """Texts in chunks of 20; a chunk that fails loses only its own texts."""
    out = {}
    for i in range(0, len(titles), 20):
        chunk = titles[i:i + 20]
        try:
            d = get_json(HE_API, {"action": "query", "prop": "extracts", "exintro": 1, "explaintext": 1,
                                  "exsentences": 3, "exlimit": 20, "redirects": 1, "titles": "|".join(chunk),
                                  "format": "json", "formatversion": 2})
        except Exception as e:  # noqa: BLE001
            print(f"WARNING: Wikipedia texts {i}: {e}", file=sys.stderr)
            continue
        out.update(texts_from_query(d.get("query", {}), chunk))
        time.sleep(1)
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pois")
    ap.add_argument("outdir")
    ap.add_argument("--bbox", required=True)
    a = ap.parse_args()
    bbox = tuple(float(v) for v in a.bbox.split(","))
    path = Path(a.pois)
    feats = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    # Each stage on its own: one failure must not lose the others' texts.
    extras = []
    try:
        extras = wikidata_places(bbox)
    except Exception as e:  # noqa: BLE001
        print(f"WARNING: Wikidata places unreachable: {e}", file=sys.stderr)
    need = [f["properties"]["wd"] for f in feats if f["properties"].get("wd") and not f["properties"].get("wp")]
    by_qid = titles_for(sorted(set(need)))
    titles = {f["properties"]["wp"] for f in feats if f["properties"].get("wp")} | set(by_qid.values()) | {e["title"] for e in extras}
    texts = extracts(sorted(titles))
    feats = attach(feats, texts, by_qid, extras)
    rows = build_index(feats)
    with open(path, "w", encoding="utf-8") as f:
        for feat in feats:
            f.write(json.dumps(feat, ensure_ascii=False, separators=(",", ":")) + "\n")
    out = Path(a.outdir) / "pois-index.json"
    out.write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    stats = {"points": len(feats), "named": len(rows), "text_osm": sum(1 for r in rows if r[5] == "osm"),
             "text_wiki": sum(1 for r in rows if r[5] == "wiki"), "wikidata_found": len(extras),
             "index_kb": round(out.stat().st_size / 1024)}
    print(json.dumps(stats))
    if not stats["text_wiki"] or not stats["wikidata_found"]:
        # Shown on the workflow run: rebuild the points (VERSION) when Wikimedia is back.
        print(f"::warning::Wikipedia texts {stats['text_wiki']}, Wikidata places {stats['wikidata_found']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
