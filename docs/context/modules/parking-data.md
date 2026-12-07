---
sourcePaths:
  - "scripts/fetch-data.mjs"
lastRefreshedCommit: 2d66b3d060f32ad9e2b1e3ee31ecb25e2eab50bf
confidence: high
confidenceReason: "Read the full data-fetch script and verified its outputs and scheduled/manual use in the README and deploy workflow."
---

# Parking data

## Purpose

The data-fetch script generates the static GeoJSON files consumed by the map. It retrieves bicycle-parking features, the Guelph boundary, and signed cycling routes from OpenStreetMap services, then writes compact feature collections to the output directory.

## Source paths

The module covers the Node.js data-fetch script. Generated `data/*.geojson` files are deliberately excluded from module globs.

## Key files and public entry points

- [fetch-data.mjs](../../../scripts/fetch-data.mjs): Run with `node scripts/fetch-data.mjs [output-dir]`; defaults to `data`.

## Dependencies

- Internal: The [Map application](../modules/map-application.md) consumes the generated files.
- External: Node.js built-ins and `fetch`; Overpass provides OSM features and Nominatim provides the city boundary.
- Dependents: [Deployment](../modules/deployment.md) runs the script and publishes its outputs.

## Data flow / important invariants

- Parking is queried within a fixed Guelph-area bounding box, converted to GeoJSON points, filtered to the boundary when available, and sorted by OSM element identifier.
- Only a selected set of OSM tags is copied to each parking feature; capacity is parsed as a positive integer or left unknown.
- Route relations are clipped to the fixed `MAP_BBOX` in the fetch script and written separately from parking and boundary data.
- Output metadata records the OpenStreetMap source, ODbL licence, data timestamp, and generation details where applicable.

## Gotchas and non-obvious behaviour

- Overpass requests rotate among endpoints within a shared time budget. If no endpoint succeeds, the parking fetch fails.
- When the boundary service fails, an existing boundary file is reused; if none exists, parking remains clipped only by the query bounding box.
- Route-refresh failures retain the previous route file, and boundary-refresh failures can retain the previous boundary, while a failed main parking fetch stops generation.
- The data-refresh workflow opens or updates a PR when the fetched data differs; it does not deploy the site.
