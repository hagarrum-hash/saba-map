#!/usr/bin/env bash
# Builds every map file into public/data (CLAUDE.md 6). Runs in GitHub Actions
# on Ubuntu; needs pmtiles, tippecanoe, python3 with osmium.
set -euo pipefail

OUT=public/data
WORK=${WORK:-work}
# Covers Eilat to the Hermon and the whole coast (checked 10 Dec 2026).
BBOX=34.20,29.45,35.95,33.45
REGION="ישראל"
GEOFABRIK=https://download.geofabrik.de/asia/israel-and-palestine/israel-and-palestine-latest.osm.pbf

mkdir -p "$OUT" "$WORK"

echo "== Basemap: newest Protomaps daily build"
BUILD=$(curl -fsSL --retry 5 https://build-metadata.protomaps.dev/builds.json | python3 -c '
import json, re, sys
keys = [b["key"] for b in json.load(sys.stdin) if re.fullmatch(r"\d{8}\.pmtiles", b["key"])]
print(sorted(keys)[-1])')
echo "build: $BUILD"
pmtiles extract "https://build.protomaps.com/$BUILD" "$OUT/basemap.pmtiles" --bbox="$BBOX" --download-threads=4
BASEMAP_DATE=$(echo "$BUILD" | sed -E 's/^([0-9]{4})([0-9]{2})([0-9]{2}).*/\1-\2-\3/')

echo "== OpenStreetMap extract (Geofabrik), checked with md5"
curl -fsSL --retry 5 -o "$WORK/israel.osm.pbf" "$GEOFABRIK"
curl -fsSL --retry 5 -o "$WORK/israel.osm.pbf.md5" "$GEOFABRIK.md5"
EXPECTED=$(cut -d' ' -f1 "$WORK/israel.osm.pbf.md5")
ACTUAL=$(md5sum "$WORK/israel.osm.pbf" | cut -d' ' -f1)
if [ "$EXPECTED" != "$ACTUAL" ]; then echo "md5 mismatch: $EXPECTED != $ACTUAL"; exit 1; fi
OSM_DATE=$(python3 -c '
import sys, osmium
h = osmium.io.Reader(sys.argv[1], osmium.osm.osm_entity_bits.NOTHING).header()
print((h.get("osmosis_replication_timestamp") or "")[:10])' "$WORK/israel.osm.pbf")
[ -n "$OSM_DATE" ] || OSM_DATE=$(date -u +%F)

echo "== Marked trails"
python3 pipeline/trails.py "$WORK/israel.osm.pbf" "$WORK" --bbox="$BBOX"
# High zooms keep full detail: accuracy matters more than file size (6.2).
tippecanoe -o "$OUT/trails.pmtiles" -l trails -Z9 -z15 \
  --simplify-only-low-zooms --no-feature-limit --no-tile-size-limit \
  --no-tiny-polygon-reduction --force "$WORK/trails.geojson"
cp "$WORK/trails-index.json" "$OUT/trails-index.json"

echo "== Points of interest"
python3 pipeline/pois.py "$WORK/israel.osm.pbf" "$WORK" --bbox="$BBOX"
tippecanoe -o "$OUT/pois.pmtiles" -l pois -Z12 -z15 -r1 \
  --no-feature-limit --no-tile-size-limit --force "$WORK/pois.geojson"

echo "== Walking network for route planning"
python3 pipeline/graph.py "$WORK/israel.osm.pbf" "$OUT" --bbox="$BBOX"

echo "== Named places for search"
python3 pipeline/places.py "$WORK/israel.osm.pbf" "$OUT" --bbox="$BBOX"

echo "== Manifest and sizes"
python3 pipeline/manifest.py "$OUT" --version "$(date -u +%F)" --region "$REGION" \
  --bbox "$BBOX" --basemap-date "$BASEMAP_DATE" --osm-date "$OSM_DATE" | tee "$WORK/sizes.txt"
