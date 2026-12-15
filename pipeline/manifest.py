#!/usr/bin/env python3
"""Write public/data/manifest.json (CLAUDE.md 6.6) and print the sizes in MB.

Run:  python pipeline/manifest.py DATADIR --version 2026-12-10 --region ישראל
          --bbox 34.20,29.45,35.95,33.45 --basemap-date 2026-12-10 --osm-date 2026-12-09
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

ROLES = {
    "basemap.pmtiles": "basemap",
    "trails.pmtiles": "trails",
    "pois.pmtiles": "pois",
    "trails-index.json": "trails-index",
    "routing.bin": "routing",
    "places-index.json": "places",
    "pois-index.json": "pois-index",
    "streams.pmtiles": "streams",
    "hikes.json": "hikes",
    "elevation.pmtiles": "elevation",
    "contours.pmtiles": "contours",
}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(4 * 1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("datadir")
    ap.add_argument("--version", required=True)
    ap.add_argument("--region", required=True)
    ap.add_argument("--bbox", required=True)
    ap.add_argument("--basemap-date", default="")
    ap.add_argument("--osm-date", default="")
    # GitHub Pages gzips application/octet-stream on the fly, which breaks
    # resuming a download with Range requests (the ranges count compressed
    # bytes). Files ending in .zip are served as they are, so the big files are
    # published under name + this suffix. Checked on 12 Dec 2026.
    ap.add_argument("--serve-suffix", default=".zip")
    a = ap.parse_args()
    d = Path(a.datadir)
    # Dates of files that did not change come from the previous manifest.
    old = {}
    if (d / "manifest.json").exists():
        old = {f["sha256"]: f.get("data_date", "") for f in json.loads((d / "manifest.json").read_text(encoding="utf-8"))["files"]}
    today = a.version
    files = []
    for name, role in ROLES.items():
        p = d / name
        big = name.endswith((".pmtiles", ".bin"))
        served = name + a.serve_suffix if big and a.serve_suffix else name
        if not p.exists() and (d / served).exists():
            p = d / served  # already renamed by an earlier run
        if not p.exists():
            print(f"missing (skipped): {name}", file=sys.stderr)
            continue
        digest = sha256(p)
        fresh = a.basemap_date if role == "basemap" else (today if role in ("elevation", "contours") else a.osm_date)
        entry = {
            "name": name,
            "role": role,
            "bytes": p.stat().st_size,
            "sha256": digest,
            "data_date": old.get(digest) or fresh or today,
        }
        if served != name:
            p.rename(d / served)
            entry["url"] = served
        files.append(entry)
    if not any(f["role"] == "basemap" for f in files):
        print("basemap.pmtiles is required", file=sys.stderr)
        return 1
    manifest = {
        "version": a.version,
        "region": {"name": a.region, "bbox": [float(v) for v in a.bbox.split(",")]},
        "files": files,
    }
    (d / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
    total = 0
    for f in files:
        total += f["bytes"]
        print(f"{f['name']:<20} {f['bytes'] / 1024 / 1024:8.1f} MB")
    print(f"{'total':<20} {total / 1024 / 1024:8.1f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
