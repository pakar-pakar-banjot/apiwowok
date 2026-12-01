"""S6: province lookup against the BIG boundary snapshot; OUTSIDE is counted, not loaded (CE-03, OQ-11)."""

# Approved snapshot (HD-08, docs/01-dataset/05-boundary-sources.md §4): BIG BATAS_KABKOTA_AR June 2026,
# generalised 0.001 deg. SHA-256 over the part_*.geojson files in sorted order. The snapshot lives in
# DATA_DIR/boundaries/ and is not committed.
BOUNDARY_DIR = "big_kabkota_2026_06_off0.001"
BOUNDARY_SHA256 = "0382eeeeb559991a41dbb9ba84d593740c4cea7614703f4c2a93d10495f3e478"
BOUNDARY_VERSION = "BIG-2026-06-g0.001-" + BOUNDARY_SHA256[:12]
