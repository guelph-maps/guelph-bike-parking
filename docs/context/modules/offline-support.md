---
sourcePaths:
  - "sw.js"
lastRefreshedCommit: 9985b7c0623660f95aeda2391083f2125bb8bedf
confidence: high
confidenceReason: "Read the service worker, its registration, the map and embed asset URLs, the build stamping, and the parking offline tests."
---

# Offline support

## Purpose

The service worker caches the map application, GeoJSON, and viewed OpenStreetMap raster tiles so the site remains useful with a weak or absent connection. The page itself manages saving the PMTiles cycling basemap because it needs range requests and whole-file storage.

## Source paths

The module covers the service worker script. The page-side PMTiles cache controller is part of the [Map application](../modules/map-application.md).

## Key files and public entry points

- [sw.js](../../../sw.js): Registers install, activate, message, and fetch handlers; the build stamps its `__BUILD__` and `__BUILT__` tokens.

## Dependencies

- Internal: The [Map application](../modules/map-application.md) registers the worker and manages the PMTiles cache; [Deployment](../modules/deployment.md) stamps app release identifiers.
- External: Browser Service Worker, Cache, Fetch, and MessageChannel APIs.
- Dependents: [Map application](../modules/map-application.md) relies on it for cached app/data resources and reports release and offline status.

## Data flow / important invariants

- Installation precaches app files (bypassing the HTTP cache) and keeps already-cached GeoJSON, fetching only missing data files; `tiles/tiles.json` is refreshed but optional, so its failure doesn't block install. The worker then calls `skipWaiting` and, on activation, `clients.claim`.
- The app precache includes `/`, `/parking/`, and `/map/`. The new cycling overlays are cached when the cycling map loads them, independently of layer visibility; older data releases without those layers do not prevent worker installation.
- The app precache includes `css/map-controls.css`, `js/map-controls.js`, `js/map-boundary.js`, and `js/map-switcher.js`, loaded from the same root-relative URLs on both map pages.
- `css/map.css`, `js/basemap.js`, `js/style.js`, and `js/map.js` are precached with `?root-paths=1`, matching the root-relative URLs in [index.html](../../../index.html). Non-navigation lookups match the full URL, so an older release's cached copies without the query aren't served to the current page.
- GeoJSON and tile metadata use stale-while-revalidate. OpenStreetMap street tiles are cached as visited and trimmed to a limit of 3,000 entries.
- Other same-origin requests are cache-first against the current app cache and fall back to the network without storing the response; navigations ignore query parameters so embed and map-view URLs share the cached page.
- PMTiles archive requests bypass the worker so range requests are handled by the page-side basemap logic.
- Only old `app-*` caches are removed on activation; data and street-tile caches persist across app releases.

## Gotchas and non-obvious behaviour

- `__BUILD__` and `__BUILT__` are replaced during deployment for app cache names and release reporting.
- Third-party search requests bypass the worker. Raster tile caching is limited to the OpenStreetMap tile host.
- The app can function without a registered worker; page code registers `/sw.js` (root scope) and catches registration failure.
- The embed pages, legacy redirect, builder assets, and `404.html` are not in `APP_FILES`, and the fetch handler does not cache them.
- Each new precached URL must exist in the deployed site, because `cache.addAll` fails the whole install if one request fails.
- The worker answers a `version` message over a `MessageChannel` port with the bare build string, or `{ build, date }` when the page asks for the date.
