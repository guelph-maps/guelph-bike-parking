---
sourcePaths:
  - "scripts/build-tiles.mjs"
  - "scripts/publish-tiles.mjs"
  - "scripts/test-tiles.mjs"
  - "scripts/tiles/**"
  - "tests/TransportationDirectionTest.java"
  - "tests/cull-pmtiles.spec.js"
lastRefreshedCommit: d3d38dbae69182ffbbc1bc9aec47c379ec065d37
confidence: high
confidenceReason: "Verified the build and publish scripts, changed schema and examples, tile test runner, and direction and cull tests."
---

# Basemap tiles

## Purpose

This pipeline builds a compact PMTiles cycling basemap from an Ontario OSM PBF extract using Planetiler and a custom schema. A publishing script copies the archive into a site directory under a content-derived filename and writes metadata used by the browser app.

## Source paths

The globs cover tile build, publish, and test scripts, the schema and its examples, and the road-direction and cull tests. Generated `build/` and `tiles/` outputs are ignored.

## Key files and public entry points

- [build-tiles.mjs](../../../scripts/build-tiles.mjs): Resolves a local PBF input, builds a bounding box with Planetiler, and culls it using per-zoom margins.
- [cull-pmtiles.mjs](../../../scripts/tiles/cull-pmtiles.mjs): Keeps tiles within the specified boundary margins, preserves tile bytes, and rewrites a PMTiles v3 archive.
- [publish-tiles.mjs](../../../scripts/publish-tiles.mjs): Publishes `build/guelph.pmtiles` into a target directory and writes `tiles.json`.
- [schema.yml](../../../scripts/tiles/schema.yml): Selects and transforms OSM features into the basemap's vector layers.
- [schema.spec.yml](../../../scripts/tiles/schema.spec.yml): Planetiler verification examples for schema inclusion, exclusions, and tag mapping.
- [test-tiles.mjs](../../../scripts/test-tiles.mjs): Runs Planetiler's `verify` command and [TransportationDirectionTest.java](../../../tests/TransportationDirectionTest.java) against the same schema and jar as the tile build.

## Dependencies

- Internal: The [Map application](../modules/map-application.md) reads the published metadata and PMTiles archive.
- External: Node.js built-ins and Java 21+ with Planetiler; input data is a local OSM PBF extract.
- Dependents: [Deployment](../modules/deployment.md) builds or restores the archive and publishes it for the site.

## Data flow / important invariants

- `build-tiles.mjs` writes `build/guelph.pmtiles`; its default input lookup uses `OSM_DATA_DIR/ontario/latest.json` or `~/Code/.osm-data/ontario/latest.json`. It does not download the extract.
- The current level 10–14 margins are 8, 8, 6, 4, and 2 km; tiles at zoom levels not listed in `MARGIN_KM` are dropped.
- The schema emits `bike_left` and `bike_right` for infrastructure on each side of a road, relative to the direction of the OSM way. A side-specific tag takes precedence over `cycleway:both`, then `cycleway`. The legacy `bike_lane` field remains for older styles.
- `publish-tiles.mjs` hashes archive bytes for the filename and writes `tiles.json` with the URL, byte size, and OSM data date when available.
- The browser uses the versioned URL so a saved basemap remains internally consistent during a visit.

## Gotchas and non-obvious behaviour

- `PLANETILER_JAR` can override the default jar path; `JAVA_HOME` and `PLANETILER_JAVA_OPTS` also affect execution.
- Transportation ways are not merged in Planetiler's tile post-processing. The merger can reverse adjoining roads and put cycling infrastructure on the wrong side; the Java test checks geometry direction and tags at zooms 10 to 14.
- Publishing removes older `guelph-*.pmtiles` files from the chosen output directory, except the current file and the previous live file in `build/previous/`.
- The map's minimum zoom is 11.5; limited tile coverage can leave blank strips near the city edge on wide or tall viewports.
- A missing or unreadable archive date is published as `null`; it does not prevent publishing.
