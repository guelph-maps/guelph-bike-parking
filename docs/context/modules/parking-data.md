---
sourcePaths:
  - "scripts/fetch-data.mjs"
  - "scripts/fetch-bike-map.mjs"
  - "scripts/osm-data.mjs"
  - "scripts/bike-map/**"
  - "tests/bike-map-data.test.mjs"
lastRefreshedCommit: ffd18bbc91f607fa861aba22a29c24707446c644
confidence: high
confidenceReason: "Read the refresh entry points, query, transformer, and weekly workflow and verified their output with pipeline tests."
---

# Map data

## Purpose

Two scripts fetch and generate static GeoJSON from OpenStreetMap services. The parking script generates the existing parking, boundary, and route files; the bike-map script generates separate infrastructure, signed-route, and amenity overlays.

## Source paths

The module covers the Node.js refresh scripts and pipeline tests. Generated `data/*.geojson` files are excluded from module globs.

## Key files and public entry points

- [fetch-data.mjs](../../../scripts/fetch-data.mjs): Run with `node scripts/fetch-data.mjs [output-dir]`; defaults to `data`.
- [fetch-bike-map.mjs](../../../scripts/fetch-bike-map.mjs): Run with `node scripts/fetch-bike-map.mjs [output-dir] [report.json]`; defaults to `data` and optionally writes a report for the delta summary listing deprecated contraflow tags and trails without a recognised surface.
- [query.mjs](../../../scripts/bike-map/query.mjs) records the upstream query revision and way exceptions. [transform.mjs](../../../scripts/bike-map/transform.mjs) builds the three overlays.
- Run the refresh and reporting tests with `npm run test:data`.

## Dependencies

- Internal: The [Map application](../modules/map-application.md) consumes the generated files.
- External: Node.js built-ins and `fetch`; Overpass provides OSM features and Nominatim provides the city boundary.
- Dependents: [Deployment](../modules/deployment.md) runs the script and publishes its outputs.

## Data flow / important invariants

- Parking is queried within a fixed Guelph-area bounding box, converted to GeoJSON points, filtered to the boundary when available, and sorted by OSM element identifier.
- Only a selected set of OSM tags is copied to each parking feature; capacity is parsed as a positive integer or left unknown.
- Route relations are clipped to the fixed `MAP_BBOX` in the fetch script and written separately from parking and boundary data.
- Output metadata records the OpenStreetMap source, ODbL licence, data timestamp, and generation details where applicable.
- The bike-map refresh uses the Guelph boundary relation `7486148`, clips the road and route geometry to the city, validates every overlay, and checks the combined size before writing. It stages overlays and the optional tagging report before publishing; if publishing fails, it restores prior outputs and retains backups if rollback also fails.
- Overlay features carry OSM identifiers. Route memberships are grouped by member way, and ways with a bike-path feature get no signed-route feature; road-side infrastructure can have two features with distinct side suffixes. Valid buffers are retained per side without affecting classification.

## Gotchas and non-obvious behaviour

- Overpass requests rotate among endpoints within a shared time budget. If no endpoint succeeds, the parking fetch fails.
- When the boundary service fails, an existing boundary file is reused; if none exists, parking remains clipped only by the query bounding box.
- Route-refresh failures retain the previous route file, and boundary-refresh failures can retain the previous boundary, while a failed main parking fetch stops generation.
- The weekly workflow stages the new bike-map overlays separately, preserving the last good set if the overlay refresh fails. It reports deprecated contraflow tags and trails without a recognised surface (which the transform draws as unpaved) even when data is unchanged or parking fails. Parking failures still block changes to the data PR. The workflow does not deploy the site.
