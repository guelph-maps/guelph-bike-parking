---
sourcePaths:
  - "index.html"
  - "parking/index.html"
  - "map/index.html"
  - "js/basemap.js"
  - "js/style.js"
  - "js/types.js"
  - "js/map.js"
  - "js/bike-map.js"
  - "js/map-controls.js"
  - "js/map-boundary.js"
  - "js/map-switcher.js"
  - "css/map.css"
  - "css/bike-map.css"
  - "css/map-controls.css"
  - "favicon.svg"
  - "icons/**"
  - "manifest.webmanifest"
  - "404.html"
  - "robots.txt"
  - "sitemap.xml"
  - "tests/basemap-cache.spec.js"
  - "tests/map-title.spec.js"
  - "tests/map-markers.spec.js"
  - "tests/bike-map.spec.js"
  - "tests/map-switcher.spec.js"
  - "tests/parking-route.spec.js"
  - "tests/visitor-count.spec.js"
  - "tests/style-validation.spec.js"
  - "tests/fixtures/basemap-cache.html"
  - "docs/bike-map-spec.md"
lastRefreshedCommit: 9985b7c0623660f95aeda2391083f2125bb8bedf
confidence: high
confidenceReason: "Checked the map entry points, shared controls, and offline asset URLs against source and browser tests."
---

# Map application

## Purpose

The standalone web app displays bicycle parking in Guelph on a Leaflet map with a cycling basemap rendered by MapLibre. It adds parking details, filters, clusters, search, route and boundary overlays, and controls for location and offline map storage. The same page is served at `/` and `/parking/`.
The standalone cycling map at `/map/` uses the same PMTiles archive and adds infrastructure, signed routes, simple parking clusters, and amenities.
On narrow screens, its Map key sits below search and its results. The phone key keeps the parking toggle and route samples visible, with trail surface variants and amenity controls in separate disclosures. At city zoom (14 and below), markers drop their white bubbles: amenities become small black symbols, parking becomes a small black circled P, and cluster counts are hidden visually but kept in accessible names. Hit areas keep their full size, and parking clusters stay above amenities. Signed routes also draw beneath the infrastructure as smaller, unringed dots at that scale. Route ways that share an end are joined into one polyline, so the dots stay evenly spaced through junctions. Infrastructure lines draw in priority order (paths over lanes over trails, with connections in a pane below signed routes), and road-side lines that end at a crossing street are trimmed to meet its nearest line.

## Source paths

The globs cover the standalone entry point and its `/parking/` alias, first-party scripts and styling, static site metadata, and map tests. Vendored libraries and generated GeoJSON are documented separately as inputs.

## Key files and public entry points

- [index.html](../../../index.html): Loads vendored browser libraries, then the style, parking types, shared controls, and parking map scripts in dependency order. It preloads MapLibre, its Leaflet adapter, and `basemap.js`, but leaves running them to `map.js`. Site asset, data, and navigation URLs are root-relative (`/js/...`, `/data/...`, `/embed/parking/`).
- [parking/index.html](../../../parking/index.html): A git symlink to `../index.html`, so the full map also loads at `/parking/`.
- [map/index.html](../../../map/index.html): Canonical cycling map page; [bike-map.js](../../../js/bike-map.js) renders its overlays, keyboard controls, and offline status. Like `index.html`, it preloads MapLibre, its Leaflet adapter, and `basemap.js` and leaves running them to the page script. It also preloads its five GeoJSON files at default priority, since the overlays are what it draws first. [bike-map.spec.js](../../../tests/bike-map.spec.js) covers the new route.
- [map-switcher.js](../../../js/map-switcher.js): Updates the shared `/map/` and `/parking/` links with the current Leaflet view. [map-switcher.spec.js](../../../tests/map-switcher.spec.js) covers view transfer, frame exclusion, and responsive placement.
- [map.js](../../../js/map.js): Reads URL options and GeoJSON, creates Leaflet layers and controls, counts visits, and exposes the interactive map behaviour.
- [map-controls.js](../../../js/map-controls.js) and [map-controls.css](../../../css/map-controls.css): Share the bottom-right zoom, location, and fullscreen controls and their dark icons and 44px targets. Parking's layer selector uses the same styling and is not shown on the cycling map. `MapBasics` also holds both maps' city bounds, zoom range and step, OpenStreetMap attribution, street-map layer, and screen-reader-labelled marker icon.
- [types.js](../../../js/types.js): Defines `window.BIKE_PARKING_TYPES`, including raw OSM type resolution and marker glyphs.
- [basemap.js](../../../js/basemap.js): Defines `window.BikeBasemap`, which selects, saves, and reports the state of the PMTiles basemap; it reads `/tiles/tiles.json`.
- [style.js](../../../js/style.js): Defines `window.bikeStyle(tilesUrl)` for the cycling basemap, with glyphs from `location.origin + '/vendor/fonts/...'`.
- [map.css](../../../css/map.css): Styles map markers, popups, controls, the legend (filters, symbol key, type list, scroll cue), and responsive layouts.
- [manifest.webmanifest](../../../manifest.webmanifest): Declares the installable app identity, name, scope, display mode, theme, and icons.
- [404.html](../../../404.html): Provides the root-relative missing-page link and image. [robots.txt](../../../robots.txt) advertises [sitemap.xml](../../../sitemap.xml), which lists the canonical public pages including `/map/`.
- Tests: [map-title.spec.js](../../../tests/map-title.spec.js) (About dialog, release links, legend layout across viewports), [map-markers.spec.js](../../../tests/map-markers.spec.js) (accessible marker and cluster names, filter summary and reset), [parking-route.spec.js](../../../tests/parking-route.spec.js) (`/parking/` options, iframes, stale caches, offline), [visitor-count.spec.js](../../../tests/visitor-count.spec.js) (GoatCounter paths and referrers), [style-validation.spec.js](../../../tests/style-validation.spec.js) (MapLibre styles built by both pages, in Chromium), and [basemap-cache.spec.js](../../../tests/basemap-cache.spec.js).

## Dependencies

- Internal: [Parking data](../modules/parking-data.md) supplies the GeoJSON; [Basemap tiles](../modules/basemap-tiles.md) supplies the tile archive and metadata; [Offline support](../modules/offline-support.md) caches app and map resources; [Embed generator](../modules/embed-generator.md) creates URLs for this page.
- External: Leaflet, Leaflet.markercluster, MapLibre GL, maplibre-gl-leaflet, and PMTiles are vendored under `vendor/`; Photon provides place search, OpenStreetMap provides optional street tiles, and GoatCounter (`gc.zgo.at/count.js`) counts visits on the public sites. The `@maplibre/maplibre-gl-style-spec` dev dependency, pinned to the version the vendored MapLibre release bundles (its `package-lock.json`), validates the styles in tests. A newer one can accept properties MapLibre doesn't know.
- Dependents: [Embed generator](../modules/embed-generator.md) generates this page's URL options and previews it in a frame; [Offline support](../modules/offline-support.md) caches its app files, including `parking/`.

## Data flow / important invariants

- Both parking addresses point to `https://guelph.bike/parking/` in the canonical link, `og:url`, and the `WebApplication` and `Dataset` JSON-LD. The sitemap omits the duplicate `/` and the `/embed.html` redirect.
- The cycling map filters cycling and amenity styles out of the shared basemap, draws them from its published GeoJSON, and ignores parking-specific URL options. Amenity toggles change only their own Leaflet layer; they do not change the URL or whether the data is fetched.
- The map reads `/data/bike-parking.geojson`, `/data/guelph-boundary.geojson`, and, when enabled, `/data/cycle-routes.geojson`. Parking features become markers and popup content; the legend and clusters summarize visible parking.
- The standalone Maps switcher transfers zoom and centre in the destination URL hash, drops map-specific query options, and is hidden in frames regardless of `embed=0`. On narrow parking maps, it moves to the lower left while the key is open so it cannot cover the filters.
- [map-boundary.js](../../../js/map-boundary.js) draws the same cached, dashed Guelph outline beneath cycling overlays on both maps at zoom 14 and below. The cycling Map key follows the zoom cutoff, and the parking layer selector preserves the user's choice when its checkbox is disabled above the cutoff.
- The manifest's `id` is `/`, preserving the identity previously derived from its root `start_url` (`./`); beta resolves that ID on its own origin.
- Parking with `access=private` or `access=no` is omitted from markers and totals. Unknown capacity is not included in summed spaces.
- URL parameters (`embed`, `lat`/`lng`/`zoom`, `types`, `covered`, `cluster`, `legend`, `basemap`, `routes`, `search`) configure the initial view, filters, legend, basemap, route overlay, search, and compact embed layout. A `#zoom/lat/lng` hash also sets the view, and outside embeds it is kept updated on `moveend`.
- The default initial view fits the fixed `CITY_BOUNDS`, not the complete boundary polygon; zoom snaps to half steps and stops at 11.5.
- In embed mode, the title becomes a "Guelph bike parking" link that opens the current path, query (minus `embed` and `builder-preview`), and hash in a new tab, so `/parking/` embeds link to `/parking/`.
- Markers and clusters use a `LabelledIcon` (a `L.DivIcon` subclass) that sets `aria-label`. Single markers are named like "Name: Type, N spaces, covered" or "..., capacity not recorded"; clusters list location and space counts plus a per-type breakdown.
- Leaflet.markercluster 2.0 sets each cluster's `aria-label` itself, so both maps pass a `clusterLabel` option to keep their descriptive cluster names. It animates without a stylesheet.
- The legend body holds a "Covered or indoor only" checkbox, a "Reset filters" button shown only while filtering, a polite live filter summary (for example "Covered or indoor only. Hidden types: Rack."), a "Map symbols" key, and a "Parking type / Spaces" list. Reset re-enables every type, clears the covered filter (including filters from the URL), and refocuses the checkbox.
- A "Scroll for more" cue under the legend shows only while the legend is open and content extends below its scrollable body; it updates on scroll, resize, and `ResizeObserver` changes.
- `map.js` builds the map and fetches the parking data before loading `maplibre-gl.js`, `leaflet-maplibre-gl.js`, and `basemap.js` in turn, so markers don't wait for MapLibre. The bike map then joins the map (unless the street map is already shown) and the top of the layer list. If a script fails to load or WebGL can't start, the half-added bike map is removed without MapLibre's teardown, the street map is shown, and About says the bike map can't be reached. An older cached `index.html` that already loaded them skips the chain.
- `bike-map.js` does the same on `/map/`: the map, street fallback, controls, and data layers start first, then the chain runs and `startBasemap()` adds the MapLibre layers. If the chain fails, the street map is shown. The service worker registers after `load`, which waits for the chain, so its precache doesn't download MapLibre at the same time.
- Both pages pass `validateStyle: false` to MapLibre, which saves about 230 ms of main-thread work on a throttled phone; `style-validation.spec.js` validates every style they build instead, including `/map/`'s modified copies.
- MapLibre draws the bike basemap beneath Leaflet. On `/map/`, a second MapLibre layer in the `bikeLabels` pane (above the cycling overlays, below markers) draws only the style's symbol layers, so street names stay above signed-route dots; the base layer omits them, and the raster fallback removes both. `basemap.js` shares each in-flight PMTiles tile between the two maps, so tiles are fetched once. The page uses PMTiles metadata to select a versioned archive and can cache a whole copy locally.
- Existing saved maps update automatically at 30 days behind, on browser-reported Wi-Fi/ethernet (Chrome on Android, per the code comment), or on rollback or missing dates; embeds and Save-Data disable automatic saving.
- Automatic saves wait for the page `load` event, the bike map's first MapLibre `idle` (when it is the basemap shown), and an idle callback, capped at 15 s. Saving or removing the copy by hand while waiting cancels that automatic save.
- The static About dialog links to `/about/` and discloses that address and place search sends typed text to Photon before Enter. Search runs after at least three trimmed characters and a 250 ms pause, using a fixed Guelph search area rather than the device's location. `map.js` fills in map counts, release details, and offline state. Beta builds such as `0.1.3-dev.abc1234` link the commit, and `...pr31` builds also link the pull request on GitHub.
- Visits are counted only on `guelph.bike` and `beta.guelph.bike`, under hostname-prefixed paths: `/guelph.bike/` or `/guelph.bike/parking/` (and the `beta.` equivalents). The GoatCounter referrer field is set to the referring site's hostname or an empty string, so `count.js` does not fall back to the full `document.referrer`. Inside an iframe the path gains " (embedded)" and `allow_frame` is set. Frames with `builder-preview=1` are excluded regardless of referrer; other same-site frames are counted. Local runs are not counted.
- The hosted GoatCounter account has individual pageview storage off and retains aggregates for 1,825 days (about five years, the hosted maximum). This account setting, not code, supports year-over-year traffic comparisons, hosting capacity planning, and optimisation for visitors' browsers, operating systems, and screen sizes.

## Gotchas and non-obvious behaviour

- Browser scripts communicate through globals, so the script order in `index.html` is significant. [Production builds](deployment.md) minify each script separately and keep its URL. The About dialog test checks the stamped version when the release test sets `PARKING_TEST_RELEASE`.
- Because the page is also served from `/parking/`, every URL in `index.html`, `map.js`, `basemap.js`, and `style.js` must stay root-relative or origin-based; relative paths would resolve under `/parking/`. The service worker registers as `/sw.js`.
- The switcher links target only `/map/` and `/parking/`; `map.js` and `bike-map.js` bind it after map initialization and update both links on `moveend`.
- On `/map/`, each parking popup ends with a `Details on the parking map` link — the sibling of the amenity popups' `Details on OpenStreetMap` link — to `/parking/#zoom/lat/lng`, centred on the rack at zoom 18 or the bike map's current zoom if closer, without the bike map's options or filters. The href is refreshed each time the popup opens, so it uses the live zoom.
- `index.html` loads `map.css`, `style.js`, and `map.js`, and `map.js` and `bike-map.js` load `basemap.js`, with a `?root-paths=1` query so an older service worker cannot serve its cached page-relative copies (per the comment in `sw.js`, which precaches the same URLs); `parking-route.spec.js` tests this.
- `parking/index.html` is a symlink in git; the site build replaces it with a regular copy for static hosts (seen in `scripts/build-site.sh`).
- The standalone app automatically saves the basemap unless embedded or the browser requests data saving. Embedded maps stream it instead.
- If the bike basemap is unavailable, the page switches to the OpenStreetMap street layer.
- Visitor-count tests intercept the public hostnames and abort `gc.zgo.at`, so they never send real visits.
- On short landscape screens (max-height 500px, min-width 600px), the open legend becomes a 490px two-column grid and shifts the bottom-right controls left; there, coarse pointers get 44px type and reset targets, and at max-width 480px the reset button is 44px tall.
