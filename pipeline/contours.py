#!/usr/bin/env python3
"""Contour lines (קווי גובה) from the Mapterhorn elevation tiles (CLAUDE.md 6.4).

Run:  python pipeline/contours.py elevation.pmtiles OUTDIR [--interval 20] [--zoom 12]

Reads the Terrarium-encoded 512 px WebP tiles at one zoom, adds the first
row/column of the neighbouring tiles so lines continue across tile edges, and
writes OUTDIR/contours.geojson (newline-delimited) with properties:
  ele  - height in metres
  idx  - 1 on every 100 m line (drawn thicker, with a label)
Lines other than index lines carry tippecanoe minzoom 13.
Sea level (0 m) is skipped: in this data the sea is flat at 0, so that line
would only trace the coast.
"""
from __future__ import annotations

import argparse
import io
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from pmtiles.reader import MmapSource, Reader, all_tiles
from skimage.measure import find_contours

SIZE = 512


def decode(data: bytes) -> np.ndarray:
    a = np.asarray(Image.open(io.BytesIO(data)).convert("RGB"), dtype=np.float32)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


def pixel_to_lonlat(z: int, gx: float, gy: float) -> tuple[float, float]:
    n = SIZE * 2 ** z
    lon = gx / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * gy / n))))
    return round(lon, 6), round(lat, 6)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("pmtiles")
    ap.add_argument("outdir")
    ap.add_argument("--interval", type=int, default=20)
    ap.add_argument("--zoom", type=int, default=12)
    a = ap.parse_args()
    z = a.zoom
    out = Path(a.outdir)
    out.mkdir(parents=True, exist_ok=True)

    with open(a.pmtiles, "rb") as f:
        reader = Reader(MmapSource(f))
        keys = [(tz, tx, ty) for (tz, tx, ty), _ in all_tiles(reader.get_bytes) if tz == z]
        cache: dict[tuple[int, int], np.ndarray | None] = {}

        def tile(x: int, y: int) -> np.ndarray | None:
            if (x, y) not in cache:
                data = reader.get(z, x, y)
                cache[(x, y)] = decode(data) if data else None
                if len(cache) > 400:  # keep memory bounded
                    cache.pop(next(iter(cache)))
            return cache[(x, y)]

        n_lines = 0
        keys.sort(key=lambda k: (k[2], k[1]))
        with open(out / "contours.geojson", "w", encoding="utf-8") as fo:
            for _, x, y in keys:
                e = tile(x, y)
                if e is None:
                    continue
                # 513 x 513: this tile plus the neighbours' first column/row, so
                # each line meets its continuation in the next tile exactly.
                g = np.empty((SIZE + 1, SIZE + 1), dtype=np.float32)
                g[:SIZE, :SIZE] = e
                right, below, corner = tile(x + 1, y), tile(x, y + 1), tile(x + 1, y + 1)
                g[:SIZE, SIZE] = right[:, 0] if right is not None else e[:, -1]
                g[SIZE, :SIZE] = below[0, :] if below is not None else e[-1, :]
                g[SIZE, SIZE] = corner[0, 0] if corner is not None else g[SIZE - 1, SIZE - 1]
                lo, hi = float(g.min()), float(g.max())
                first = math.ceil(lo / a.interval) * a.interval
                for level in range(first, int(math.floor(hi)) + 1, a.interval):
                    if level == 0:
                        continue
                    for line in find_contours(g, level):
                        if len(line) < 3:
                            continue
                        # row/col are pixel centres: global = tile * 512 + index + 0.5
                        coords = [pixel_to_lonlat(z, x * SIZE + c + 0.5, y * SIZE + r + 0.5)
                                  for r, c in line[:: 1 if len(line) < 40 else 2]]
                        if coords[-1] != pixel_to_lonlat(z, x * SIZE + line[-1][1] + 0.5, y * SIZE + line[-1][0] + 0.5):
                            coords.append(pixel_to_lonlat(z, x * SIZE + line[-1][1] + 0.5, y * SIZE + line[-1][0] + 0.5))
                        idx = 1 if level % 100 == 0 else 0
                        feat = {"type": "Feature", "properties": {"ele": level, "idx": idx},
                                "geometry": {"type": "LineString", "coordinates": coords}}
                        if not idx:
                            feat["tippecanoe"] = {"minzoom": 13}
                        fo.write(json.dumps(feat, separators=(",", ":")) + "\n")
                        n_lines += 1
    print(json.dumps({"tiles": len(keys), "lines": n_lines,
                      "mb": round((out / "contours.geojson").stat().st_size / 1048576, 1)}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
