#!/usr/bin/env bash
# Builds every map file into public/data (CLAUDE.md 6). Runs in GitHub Actions
# on Ubuntu; needs pmtiles, tippecanoe, python3 with osmium, numpy, pillow,
# scikit-image and pmtiles.
#
# INCREMENTAL=1 builds only the files that are missing from public/data, so a
# phone that already has the other files downloads only the new ones (their
# content, and so their sha256, stays the same).
set -euo pipefail

OUT=public/data
WORK=${WORK:-work}
# Covers Eilat to the Hermon and the whole coast (checked 10 Dec 2026).
BBOX=34.20,29.45,35.95,33.45
REGION="ישראל"
GEOFABRIK=https://download.geofabrik.de/asia/israel-and-palestine/israel-and-palestine-latest.osm.pbf
MAPTERHORN=https://download.mapterhorn.com/planet.pmtiles

mkdir -p "$OUT" "$WORK"

# Bump a version here when the way a file is built changes: the next
# incremental build then rebuilds that file only.
# One line: the workflow reads this list (build-data.yml). pois 3: the texts
# lost to Wikipedia's "too many requests" on 15 Dec, fetched again.
declare -A VERSION=([routing.bin]=2 [pois.pmtiles]=3 [pois-index.json]=2 [hikes.json]=1)

# need FILE: true when FILE (or its served .zip copy) must be built.
need() {
  [ "${INCREMENTAL:-0}" != 1 ] && return 0
  local want="${VERSION[$1]:-1}" have
  have=$(cat "$OUT/.versions/$1" 2>/dev/null || echo 1)
  [ "$want" != "$have" ] && return 0
  [ ! -f "$OUT/$1" ] && [ ! -f "$OUT/$1.zip" ]
}
# built FILE: remember which version of FILE is in public/data.
built() {
  mkdir -p "$OUT/.versions"
  echo "${VERSION[$1]:-1}" > "$OUT/.versions/$1"
}

if need basemap.pmtiles; then
  echo "== Basemap: newest Protomaps daily build"
  BUILD=$(curl -fsSL --retry 5 https://build-metadata.protomaps.dev/builds.json | python3 -c '
import json, re, sys
keys = [b["key"] for b in json.load(sys.stdin) if re.fullmatch(r"\d{8}\.pmtiles", b["key"])]
print(sorted(keys)[-1])')
  echo "build: $BUILD"
  rm -f "$OUT/basemap.pmtiles.zip"
  pmtiles extract "https://build.protomaps.com/$BUILD" "$OUT/basemap.pmtiles" --bbox="$BBOX" --download-threads=4
  echo "$BUILD" | sed -E 's/^([0-9]{4})([0-9]{2})([0-9]{2}).*/\1-\2-\3/' > "$WORK/basemap-date"
fi

OSM_FILES="trails.pmtiles pois.pmtiles pois-index.json streams.pmtiles hikes.json routing.bin places-index.json trails-index.json"
osm_needed=0
for f in $OSM_FILES; do if need "$f"; then osm_needed=1; fi; done
if [ "$osm_needed" = 1 ]; then
  echo "== OpenStreetMap extract (Geofabrik), checked with md5"
  curl -fsSL --retry 5 -o "$WORK/israel.osm.pbf" "$GEOFABRIK"
  curl -fsSL --retry 5 -o "$WORK/israel.osm.pbf.md5" "$GEOFABRIK.md5"
  EXPECTED=$(cut -d' ' -f1 "$WORK/israel.osm.pbf.md5")
  ACTUAL=$(md5sum "$WORK/israel.osm.pbf" | cut -d' ' -f1)
  if [ "$EXPECTED" != "$ACTUAL" ]; then echo "md5 mismatch: $EXPECTED != $ACTUAL"; exit 1; fi
  python3 -c '
import sys, osmium
h = osmium.io.Reader(sys.argv[1], osmium.osm.osm_entity_bits.NOTHING).header()
print((h.get("osmosis_replication_timestamp") or "")[:10])' "$WORK/israel.osm.pbf" > "$WORK/osm-date"
fi

if need trails.pmtiles || need trails-index.json; then
  echo "== Marked trails"
  python3 pipeline/trails.py "$WORK/israel.osm.pbf" "$WORK" --bbox="$BBOX"
  # High zooms keep full detail: accuracy matters more than file size (6.2).
  rm -f "$OUT/trails.pmtiles.zip"
  tippecanoe -o "$OUT/trails.pmtiles" -l trails -Z9 -z15 \
    --simplify-only-low-zooms --no-feature-limit --no-tile-size-limit \
    --no-tiny-polygon-reduction --force "$WORK/trails.geojson"
  cp "$WORK/trails-index.json" "$OUT/trails-index.json"
fi

if need pois.pmtiles || need pois-index.json; then
  echo "== Points of interest, with texts from OSM and Hebrew Wikipedia"
  python3 pipeline/pois.py "$WORK/israel.osm.pbf" "$WORK" --bbox="$BBOX"
  python3 pipeline/wiki.py "$WORK/pois.geojson" "$OUT" --bbox="$BBOX"
  rm -f "$OUT/pois.pmtiles.zip"
  tippecanoe -o "$OUT/pois.pmtiles" -l pois -Z12 -z15 -r1 \
    --no-feature-limit --no-tile-size-limit --force "$WORK/pois.geojson"
  built pois.pmtiles
  built pois-index.json
fi

if need streams.pmtiles; then
  echo "== Streams and rivers (the basemap has none below zoom 13)"
  python3 pipeline/streams.py "$WORK/israel.osm.pbf" "$WORK" --bbox="$BBOX"
  rm -f "$OUT/streams.pmtiles.zip"
  tippecanoe -o "$OUT/streams.pmtiles" -l streams -Z11 -z14 \
    --no-feature-limit --no-tile-size-limit --force "$WORK/streams.geojson"
fi

if need hikes.json; then
  echo "== Ready hikes: named hiking routes of 2-20 km, with texts"
  python3 pipeline/hikes.py "$WORK/israel.osm.pbf" "$OUT" --bbox="$BBOX"
  built hikes.json
fi

if need routing.bin; then
  echo "== Walking network for route planning"
  rm -f "$OUT/routing.bin.zip"
  python3 pipeline/graph.py "$WORK/israel.osm.pbf" "$OUT" --bbox="$BBOX"
  built routing.bin
fi

if need places-index.json; then
  echo "== Named places for search"
  python3 pipeline/places.py "$WORK/israel.osm.pbf" "$OUT" --bbox="$BBOX"
fi

if need elevation.pmtiles || need contours.pmtiles; then
  echo "== Elevation (Mapterhorn, Terrarium WebP 512 px, up to zoom 12)"
  rm -f "$OUT/elevation.pmtiles.zip"
  pmtiles extract "$MAPTERHORN" "$OUT/elevation.pmtiles" --bbox="$BBOX" --maxzoom=12 --download-threads=4
  echo "== Contour lines every 20 m"
  python3 pipeline/contours.py "$OUT/elevation.pmtiles" "$WORK" --interval 20 --zoom 12
  rm -f "$OUT/contours.pmtiles.zip"
  tippecanoe -o "$OUT/contours.pmtiles" -l contours -Z11 -z14 \
    --no-feature-limit --no-tile-size-limit --force "$WORK/contours.geojson"
fi

echo "== Manifest and sizes"
BASEMAP_DATE=$(cat "$WORK/basemap-date" 2>/dev/null || true)
OSM_DATE=$(cat "$WORK/osm-date" 2>/dev/null || true)
python3 pipeline/manifest.py "$OUT" --version "$(date -u +%F)" --region "$REGION" \
  --bbox "$BBOX" --basemap-date "${BASEMAP_DATE:-}" --osm-date "${OSM_DATE:-}" | tee "$WORK/sizes.txt"
