# Guelph Bike Parking Map

A full-screen, mobile-friendly map of bicycle parking in Guelph, Ontario. Each location
shows an icon for the type of rack (stands, wheel bender, shelter, lockers, …), a badge
with the number of bike spaces, and a little roof when it's covered. Nearby locations
are grouped and their spaces added up: spots of one type show as a stacked pin of that
type, mixed ones in the colours of the types they contain, and a group gets the roof if
any spot in it is covered. Private parking
(`access=private`) is left off. The map can be embedded in other websites, such as
GCAT's, with an `<iframe>`. The standalone map works with no signal after the
whole city's bike map is saved on the device (about 2.4 MB).

Production at **https://guelph.bike/**. This version serves the parking map at
both `/` and `/parking/`.

- **Map:** both addresses use `index.html`: our own cycling base map, address search, filter by rack type or
  covered, city boundary, optional cycling-route overlay, "my location", full-screen
  button, and an About panel behind the title (or its "i") that also gives the version and
  its release date, "Update now" when a newer one is ready (the "i" gets a dot), and
  "Clear cache & reload"
- **Embed pages:** `/embed/` and `/embed/parking/`
- **Cycling map:** `/map/` shows paths, painted lanes, trail surfaces, signed routes,
  simple parking clusters, and amenities. The **Map key** controls repair stations,
  drinking water, and washrooms independently. Address and place search sends a query
  to Photon when submitted. Each parking popup ends with a **Details on the parking
  map** link — the sibling of the amenity popups' `Details on OpenStreetMap` — opening
  `/parking/` centred on that rack at zoom 18 (or the bike map's current zoom if
  closer) with no filters copied over.
- **Data:** generated into `data/` from [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL)

The cycling map shares the saved PMTiles basemap with the parking map and caches
its overlays when visited, including layers turned off at the time. A missing
overlay is reported separately. See the [bike map spec](docs/bike-map-spec.md#embed-url-contract)
for supported `/map/` URL options; parking filters do not apply.

The map key's space totals exclude locations without a recorded capacity. Filters can be
cleared with **Reset filters**, which shows all parking
types, including when the initial view was configured with `types` or `covered`.
The key uses a compact coverage filter without a separate capacity disclaimer.
On narrow screens, it uses compact parking-type rows and reserves room for the
roof icons. A scrolling cue indicates when more content remains below.

## Embedding

Use the following `/parking/` embed after an app release containing this change
is deployed to **production**. A beta deployment or merge to `main` does not
enable that production address. Until then, keep using `https://guelph.bike/`.
Existing embeds that point to `/` still work.

```html
<iframe src="https://guelph.bike/parking/"
        title="Map of bike parking in Guelph"
        width="100%" height="500" style="border:0;max-width:100%;"
        loading="lazy" allow="geolocation; fullscreen" allowfullscreen
        referrerpolicy="strict-origin-when-cross-origin"></iframe>
<p><a href="https://guelph.bike/parking/">Guelph bike parking map</a>, with data from OpenStreetMap</p>
```

Once released, open [the embed generator](https://guelph.bike/embed/parking/),
choose your options, and copy the code. The generated iframe and fallback link
use the production parking address, even when previewing the builder on beta.
The old `/embed.html` address redirects to the builder.

Keep the link under the map: it gives search engines a crawlable link back to the map,
and provides a fallback for visitors when the iframe is blocked.

Inside an iframe the map switches to a compact layout on its own: the key starts
collapsed by default, and scroll-wheel zoom waits for a click or focus. The
**Guelph bike parking ↗** link opens the full map at the same address in a new
tab, keeping the URL options (except `embed`) and the starting position fragment.
`allow="geolocation; fullscreen"` lets the "my location" and full-screen buttons
work where supported. Embedded maps stream tiles instead of saving the whole
basemap automatically. Open the full map to save it for offline use.

URL parameters:

| Parameter | Effect |
| --- | --- |
| `lat`, `lng`, `zoom` | Starting view, e.g. `?lat=43.5446&lng=-80.2489&zoom=16` |
| `types` | Only these types, comma-separated: `stands`, `wave`, `rack`, `bollard`, `wall_loops`, `ground_slots`, `shed`, `lockers`, `building`, `two-tier`, `other`, `unknown` |
| `covered=1` | Only covered or indoor parking |
| `cluster=0` | Show every location instead of grouping |
| `legend` | `open`, `closed` or `0` (hidden) |
| `basemap=street` | Start with OpenStreetMap's street map instead of the bike map (online only) |
| `routes=1` | Show signed cycling routes from OpenStreetMap on top |
| `search=0` | Hide the address search box |
| `embed` | `1` forces the compact layout, `0` turns it off inside an iframe |

You can also set the starting view with `#zoom/lat/lng`, for example
`/parking/?legend=open#16/43.5446/-80.2489`. If both `lat` and `lng` are set in
the query, they take precedence over the fragment.

## Data

The map reads static GeoJSON files, so it loads fast and doesn't depend on the
Overpass API being up while people use it. `scripts/fetch-data.mjs` downloads bike
parking from the Overpass API and the city boundary from Nominatim, keeps only parking
inside city limits, and writes `data/bike-parking.geojson` and
`data/guelph-boundary.geojson`, plus signed cycling routes (`route=bicycle` relations,
clipped to the map area) in `data/cycle-routes.geojson`. Each file has one feature per
line, sorted by OpenStreetMap id, so a diff shows exactly which racks or routes changed.

The sites only ever publish the data committed in `data/`, so a bad edit in OpenStreetMap
or an Overpass outage can't reach them. Every Monday `.github/workflows/data-refresh.yml`
runs the script and, if anything changed, keeps one pull request open with the new data
and a summary from `scripts/delta-summary.mjs`: new, removed and changed racks, who
mapped them, and anything worth checking. Merging it updates beta, and a data release
publishes it to production (see [Deploying](#deploying)).

`node scripts/fetch-bike-map.mjs [output-dir] [report.json]` refreshes the
separate `/map/` overlays: `bike-infrastructure.geojson`, `bike-signed-routes.geojson`,
and `bike-amenities.geojson`. It clips against Guelph's OSM boundary (relation
`7486148`) and validates all three outputs before writing any. It does not change
the parking files or data format. The CLI stages the overlays and optional
report before publishing, and restores the previous files if publication fails.
If rollback also fails, it retains the backups and reports their paths. The
weekly workflow stages the overlays and keeps the previous ones if the bike-map
refresh fails. Deprecated contraflow tags and trails without a recognised surface
(drawn as unpaved) are listed in the refresh PR
when one is needed, and in the workflow summary even if there is no data diff or
the parking refresh fails. A failed parking refresh still blocks PR changes; a
failed overlay refresh does not replace or close an existing refresh PR.
Run the offline pipeline tests with `npm run test:data`. The [bike-map spec][bike-map-spec]
describes the source queries and classification rules.

[bike-map-spec]: docs/bike-map-spec.md#data-and-releases

Address search uses [Photon](https://photon.komoot.io) (OpenStreetMap data) and also
matches parking names.

The best way to fix wrong or missing parking is to edit OpenStreetMap: every popup
has a "Details / fix" link. The tags the map uses:

- `amenity=bicycle_parking`
- `bicycle_parking=*` → icon (`stands`, `wave`, `rack`, `wall_loops`, `bollard`, `shed`, `lockers`, …)
- `capacity=*` → number on the badge (`?` when missing)
- `covered`, `indoor`, `fee`, `access`, `lit`, `operator`, `name`, `mapillary`, `panoramax`

The map is only as good as these tags, so if a rack's `capacity` or type is wrong, fix it in OSM.

## Bike base map

The default base map is ours: vector tiles of Guelph and its surroundings in one
[PMTiles](https://docs.protomaps.com/pmtiles/) file, drawn by
[MapLibre GL](https://maplibre.org) underneath Leaflet. All of Guelph at every zoom is
about 2.4 MB, so the app saves the whole file on the device (`js/basemap.js`) and the map
works with no signal anywhere in the city. The save starts once the first view has
loaded, so it doesn't slow down the map people are waiting for. It's styled for
cycling (`js/style.js`):

- solid blue: cycleways and paths designated for bikes; dashed blue: bikes allowed;
  dashed brown: unpaved
- blue road edges: painted bike lanes (thicker for separated tracks); dashed blue line on
  a road: shared lane
- orange dots: dismount; faint grey: footpaths without bike access
- bike shops, repair stands, drinking water and toilets

The tiles are built with [Planetiler](https://github.com/onthegomap/planetiler) and the
custom schema in `scripts/tiles/schema.yml`, which keeps only what the style draws
(each layer's classes and attributes are described in its comments; test cases in
`schema.spec.yml`). They're built from Geofabrik's Ontario extract every Monday evening,
or by hand (Actions → Build base map tiles). A week whose tiles match the last file's
(`scripts/tiles-changed.mjs`) publishes nothing. Otherwise the result is a draft data
release holding `guelph.pmtiles`, replacing any older such draft: beta uses it straight
away, and publishing the draft puts it on production. Production always takes the newest
data release by name, with the parking data from its build's commit, so publishing an
older draft late changes nothing. A data release without a tile file keeps the one before it.
`scripts/publish-tiles.mjs` copies the file into the site
under a content-hashed name and writes `tiles/tiles.json`. Each deploy also keeps the
file the site was serving until then (`scripts/get-live-tiles.sh`), so a page that's
streaming it when a new map goes live keeps its tiles; the one before that is dropped.

Streaming maps (embeds, and phones that haven't saved the map) always show the newest
file. A phone that has saved an older copy doesn't fetch every new one, since each is
about 2.4 MB: it updates in the background once its copy's OpenStreetMap data is 30 days behind,
or sooner when Chrome on Android reports Wi-Fi (iPhones don't say), and switches on the
next visit. It also replaces the saved copy when the site rolls back to an older map.
About shows the saved copy's date and an "Update saved map" button.

To build locally (Java 25+ and the
[Planetiler jar](https://github.com/onthegomap/planetiler/releases)):

```sh
PLANETILER_JAR=path/to/planetiler.jar node scripts/build-tiles.mjs [ontario.osm.pbf]
node scripts/publish-tiles.mjs        # → tiles/ for the local server
PLANETILER_JAR=path/to/planetiler.jar npm run test:tiles  # schema and line direction tests
```

Without an argument, `build-tiles.mjs` reads the Ontario extract named in
`$OSM_DATA_DIR/ontario/latest.json` (default `~/Code/.osm-data`). It takes about a minute.
Each zoom level covers the city boundary in `data/guelph-boundary.geojson` grown by
its own margin, from 8 km at the most zoomed-out level to 2 km close up (`MARGIN_KM`).
Transportation ways are kept separate: merging adjoining ways can reverse a segment
and put its `bike_left` / `bike_right` infrastructure on the wrong side of the road.

## Running locally

Use a static file server that supports HTTP range requests (the map streams tiles from
the PMTiles file before it's saved), for example:

```sh
npx http-server -c-1 .
# open http://localhost:8080/ or http://localhost:8080/parking/
```

In a source checkout, `parking/index.html` is a symlink to `index.html`. The
deployment build publishes both as regular files. To preview that output
instead, run `scripts/build-site.sh HEAD HEAD` and serve `_site/`.

For a production build, run `npm ci` first and pass an app release tag to
`scripts/build-site.sh`, for example `scripts/build-site.sh v0.1.2 data-2026-12-05`.
Terser minifies each file in `_site/js/` and writes a separate source map for
debugging. Script URLs, vendored libraries and the service worker's version
stamping stay the same. Beta and local `HEAD` builds keep readable scripts.

Windows checkouts need Git symlink support (for example, Developer Mode with
`core.symlinks=true`). Otherwise `parking/index.html` is checked out as a text
file, and `/parking/` previews and tests cannot load the map.

Python's `http.server` doesn't support range requests, so the bike map only shows up
there once the whole file has been saved.

Opening `index.html` straight from disk won't work, because browsers block loading
the data file from `file://`.

## Tests

The same Playwright suite runs in WebKit (Safari), Firefox (Gecko), and Chromium
(Chrome). The tests cover both map addresses, the compact iframe layout,
offline navigation, and first visits to `/parking/` with an older app cache.
The browser-cache tests mock PMTiles responses to check that streamed range requests
and offline downloads use `no-store`, that the map waits until its first view has
loaded before saving, and that saving a new offline copy removes the
outdated one. These tests cover browser engines rather than installed browser apps or
live hosting.

Run locally with Node.js 26. The tests start their own Node.js static server; Python
is not required.

```sh
npm ci
npx playwright install --with-deps webkit firefox chromium
npm test
```

To run one browser, install that browser and use its matching command:

```sh
npm run test:webkit
npm run test:firefox
npm run test:chromium
```

`npm run test:production` builds the committed app at `HEAD` twice in a temporary
local clone, once as a development build and once with a test release tag. It
compares gzipped script sizes, checks the source maps and vendored files, then
runs Playwright against the release. The Chromium workflow also runs this check
with `npm run test:production -- --project=chromium`.

The [WebKit](.github/workflows/webkit-tests.yml),
[Firefox](.github/workflows/firefox-tests.yml), and
[Chromium](.github/workflows/chromium-tests.yml) workflows each run the same suite
on pushes to `main`, pull requests and manual dispatch, using Node.js 26 inside the
Playwright Docker image. Keep the image version in sync with the Playwright version
in `package-lock.json`. The container supplies browser system dependencies;
`npx playwright install <browser>` reuses its browser or downloads the matching
version if needed, without `--with-deps`.

The WebKit workflow also runs schema and line direction tests in a separate Java 25
job with Planetiler 0.11.2.

Firefox CI runs with `xvfb-run` and `--headed` to provide a virtual display for the
map's WebGL renderer.

New pull-request runs cancel older runs for the same PR. Every `main` and manually
dispatched run is preserved, including pending runs.

## Deploying

There are two sites, both built by `.github/workflows/deploy.yml`:

- **Beta**, [beta.guelph.bike](https://beta.guelph.bike/), follows `main`: every merge
  updates it. It's a separate address, so its offline copy can't touch the production
  site's. Pages hosts one site per repository, so the build is pushed to
  `Coehill/guelph-bike-parking-beta`, which holds nothing else. Beta now requires
  `tiles/tiles.json`; if no release has `guelph.pmtiles`, the deploy fails instead of
  publishing a street-map-only fallback. The push uses a passphrase-protected deploy key:
  set `BETA_DEPLOY_KEY` and `BETA_DEPLOY_KEY_PASSPHRASE` in the source repo's Actions
  secrets, and add the matching public key as a write-enabled deploy key on
  `Coehill/guelph-bike-parking-beta`.

  To try a pull request on beta, open Actions, then Deploy site, then Run workflow. Leave
  the branch on `main` and enter the pull request number. Tick the base map box
  to build the map from the pull request too (a few minutes longer); that map
  goes only to beta, never into a data release. The next merge to `main` puts
  beta back. Only branches of this repository work, not forks.
- **Production**, [guelph.bike](https://guelph.bike/), only changes when someone publishes
  a GitHub release. A `v*` release publishes that app tag with the latest data release,
  and a `data-*` release publishes the latest data release with the latest app release. Data
  always goes to the newest tag by name, so publishing an older draft late can't roll it back.

| Release | Tag | Puts on production |
|---|---|---|
| App | `v0.1.0` | the app files at that tag |
| Data | `data-2026-11-09` | `data/` at the newest data release, and the newest published `guelph.pmtiles` up to it |

Publish weekly base map drafts only once an app release newer than v0.1.1 is live. Phones
on v0.1.1 or older download the whole map (about 2.4 MB) again whenever the file changes.

The production deploy fails at "Get the base map" if no published data release up to the
chosen one has `guelph.pmtiles`. The weekly build never changes the file on a published release.

To go back, run the Deploy site workflow from a release tag and name the older app or data
release. Beta shows the next version with `-dev` (`0.1.1-dev`), worked out from the
latest tag, so nothing needs bumping by hand.

`DATA_FORMAT` says which data the app can read, and `data/FORMAT` which it was written
as. Bump `DATA_FORMAT` when a change to the data or the tile schema would break an older
app, and refresh the data. Production deploys run a preflight check for missing refs and
format files, then refuse a mismatch and leave the site as it is, so such a change needs
both an app and a data release: the first one fails, and the second goes live.

Every library is vendored in `vendor/`, byte-identical to its npm release, so the map
loads nothing from third-party CDNs: Leaflet 1.9.4, Leaflet.markercluster 2.0.0,
MapLibre GL 5.24.2 (patched 5.x line; 6.x is ES modules only),
@maplibre/maplibre-gl-leaflet 0.1.4, PMTiles 4.5.0, and Noto Sans glyphs (Latin and
punctuation ranges) from [protomaps/basemaps-assets](https://github.com/protomaps/basemaps-assets).
When MapLibre is updated, set the `@maplibre/maplibre-gl-style-spec` dev dependency to the
version in that release's `package-lock.json`, so the style tests match what MapLibre accepts.

## Visitor stats

Visits are counted with [GoatCounter](https://www.goatcounter.com/) without analytics
cookies. Individual pageview storage is disabled for this account. The dashboard is at
[osm-guelph.goatcounter.com](https://osm-guelph.goatcounter.com/) (sign in to see it).
The account is shared with other sites, so each path starts with the site's hostname.
Filter by path to see one site or map:

| Address | Path | Embedded path |
|---|---|---|
| [guelph.bike](https://guelph.bike/) | `/guelph.bike/` | `/guelph.bike/ (embedded)` |
| [guelph.bike/parking/](https://guelph.bike/parking/) | `/guelph.bike/parking/` | `/guelph.bike/parking/ (embedded)` |
| [beta.guelph.bike](https://beta.guelph.bike/) | `/beta.guelph.bike/` | `/beta.guelph.bike/ (embedded)` |
| [beta.guelph.bike/parking/](https://beta.guelph.bike/parking/) | `/beta.guelph.bike/parking/` | `/beta.guelph.bike/parking/ (embedded)` |

Previously, both guelph.bike maps were counted together under `/guelph-bike-parking/`,
both beta maps under `/beta/`, and embedded maps weren't counted. For standalone and
embedded visits, the analytics referrer field contains only the referring site's
hostname, if the browser provides one.
The builder adds `builder-preview=1` only to its preview iframe, so it isn't counted even
when the referrer is suppressed. Other same-site embeds are counted. The flag is not
included in copied embed code or the link to the full map. Local and test runs aren't
counted. The counter is set up near the top of `js/map.js`.

GoatCounter is set to retain aggregate visit statistics for up to 1,825 days (about
five years). We use them to compare traffic year over year, plan hosting capacity,
and optimise the site for visitors' devices based on browser, operating-system,
and screen-size statistics.

## Offline

Guelph's mobile signal is patchy, so the map is built to work without it. `sw.js` is a
service worker that:

- precaches the app (HTML, CSS, JS, vendored libraries, fonts, icons) per release. The
  deploy stamps the app's version into the cache name, so each release replaces the old
  copy, and a deploy that only refreshes the data isn't a release;
- serves the parking data, city boundary and cycling routes from cache at once and
  refreshes them in the background ("stale-while-revalidate");
- keeps OpenStreetMap street-map tiles as you browse, cache-first, capped at about
  3,000 tiles (~50 MB). OpenStreetMap's tile policy doesn't allow downloading them in bulk.

The bike base map file is saved by the page itself (Cache API), automatically on the
full site, unless the browser asks to save data. Embedded maps stream tiles instead, since
each embedding site would keep its own copy. The About panel shows whether the map is
saved, with buttons to save, update or remove it; saving also asks the browser to keep
the data when storage runs low.

Nothing waits on the network when a saved copy exists, because a weak connection hangs
where no connection fails fast. When the browser reports being offline, the map says
it's showing the saved copy. `manifest.webmanifest` makes the map installable as an app.
On iPhone that matters: Safari clears a site's saved data after about a week without a
visit unless it's added to the home screen.

## Credits

- Mastodon and Bluesky footer icons: [Simple Icons](https://github.com/simple-icons/simple-icons) (CC0-1.0)
- Bike map point icons: [Font Awesome Free](https://fontawesome.com) 7.3.1 by Fonticons, Inc. ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/))
- Map data © OpenStreetMap contributors, ODbL
- Street map tiles: OpenStreetMap
- Search: [Photon](https://photon.komoot.io) by Komoot
- [Leaflet](https://leafletjs.com) (BSD-2-Clause), [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster) (MIT),
  [MapLibre GL JS](https://maplibre.org) (BSD-3-Clause), [maplibre-gl-leaflet](https://github.com/maplibre/maplibre-gl-leaflet) (ISC),
  [PMTiles](https://github.com/protomaps/PMTiles) (BSD-3-Clause), [Planetiler](https://github.com/onthegomap/planetiler) (Apache-2.0, build only),
  Noto Sans (SIL Open Font License)
