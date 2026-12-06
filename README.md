# Guelph Bike Parking Map

A full-screen, mobile-friendly map of bicycle parking in Guelph, Ontario. Each location
shows an icon for the type of rack (stands, wheel bender, shelter, lockers, …), a badge
with the number of bike spaces, and a little roof when it's covered. Nearby locations
are grouped and their spaces added up: spots of one type show as a stacked pin of that
type, mixed ones in the colours of the types they contain, and a group gets the roof if
any spot in it is covered. Private parking
(`access=private`) is left off. The map can be embedded in other websites, such as
GCAT's, with an `<iframe>`. It works with no signal: the whole city's bike map is
saved on the device (about 1.3 MB).

Production at **https://guelph.bike/**

- **Map:** `index.html`: our own cycling base map, address search, filter by rack type or
  covered, city boundary, optional cycling-route overlay, "my location", full-screen
  button, and an About panel behind the title (or its "i") that also gives the version and
  its release date, "Update now" when a newer one is ready (the "i" gets a dot), and
  "Clear cache & reload"
- **Embed code generator:** `embed.html`
- **Data:** generated into `data/` from [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL)

The map key's space totals exclude locations without a recorded capacity. Filters can be
cleared with **Reset filters**, which shows all parking
types, including when the initial view was configured with `types` or `covered`.
The key uses a compact coverage filter without a separate capacity disclaimer.
On narrow screens, it uses compact parking-type rows and reserves room for the
roof icons. A scrolling cue indicates when more content remains below.

## Embedding

Open `embed.html` on the published site to choose options and copy the code. The
basic version:

```html
<iframe src="https://guelph.bike/"
        title="Map of bike parking in Guelph"
        width="100%" height="500" style="border:0;max-width:100%;"
        loading="lazy" allow="geolocation; fullscreen" allowfullscreen></iframe>
<p><a href="https://guelph.bike/">Guelph bike parking map</a>, with data from OpenStreetMap</p>
```

Keep the link under the map: it gives search engines a crawlable link back to the map,
and provides a fallback for visitors when the iframe is blocked.

Inside an iframe the map switches to a compact layout on its own: the key starts
collapsed, scroll-wheel zoom waits for a click so it doesn't take over page scrolling,
and a link opens the full map in a new tab. `allow="geolocation; fullscreen"` lets the
"my location" and full-screen buttons work.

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
about 1.3 MB, so the app saves the whole file on the device (`js/basemap.js`) and the map
works with no signal anywhere in the city. It's styled for cycling (`js/style.js`):

- solid blue: cycleways and paths designated for bikes; dashed blue: bikes allowed;
  dashed brown: unpaved
- blue road edges: painted bike lanes (thicker for separated tracks); dashed blue line on
  a road: shared lane
- orange dots: dismount; faint grey: footpaths without bike access
- bike shops, repair stands, drinking water and toilets

The tiles are built with [Planetiler](https://github.com/onthegomap/planetiler) and the
custom schema in `scripts/tiles/schema.yml`, which keeps only what the style draws
(each layer's classes and attributes are described in its comments; test cases in
`schema.spec.yml`), up to level 13. Our own step then trims them to what `js/style.js`
draws and stores them in our own compact layout, which `js/gbt.js` turns back into
vector tiles in MapLibre's workers, cutting the close-up levels 14 and 15 from level 13
as the map asks for them. How and why: [docs/basemap-pipeline.md](docs/basemap-pipeline.md).
They're built from Geofabrik's Ontario extract every Monday evening, or by hand
(Actions → Build base map tiles). A week whose tiles match the last file's
(`scripts/tiles-changed.mjs`) publishes nothing. Otherwise the result is a draft data
release holding `guelph.v2.pmtiles` (named for the map format, see
[Breaking data changes](#breaking-data-changes)), replacing any older such draft: beta uses
it straight away, and publishing the draft puts it on production. Production always takes
the newest data release by name, with the parking data from its build's commit, so
publishing an older draft late changes nothing. A data release without a tile file keeps
the one before it. `scripts/publish-tiles.mjs` copies the file into the site under a
content-hashed name and writes `tiles/tiles.v2.json`. Each deploy also keeps the file the
site was serving until then (`scripts/get-live-tiles.sh`), so a page that's streaming it
when a new map goes live keeps its tiles; the one before that is dropped.

Streaming maps (embeds, and phones that haven't saved the map) always show the newest
file. A phone that has saved an older copy doesn't fetch every new one, since each is
about 1.3 MB: it updates in the background once its copy's OpenStreetMap data is 30 days behind,
or sooner when Chrome on Android reports Wi-Fi (iPhones don't say), and switches on the
next visit. It also replaces the saved copy when the site rolls back to an older map.
About shows the saved copy's date and an "Update saved map" button.

To build locally (Java 21+ and the
[Planetiler jar](https://github.com/onthegomap/planetiler/releases)):

```sh
PLANETILER_JAR=path/to/planetiler.jar node scripts/build-tiles.mjs [ontario.osm.pbf]
node scripts/publish-tiles.mjs        # → tiles/ for the local server
java -jar path/to/planetiler.jar verify scripts/tiles/schema.yml   # schema tests
```

Without an argument, `build-tiles.mjs` reads the Ontario extract named in
`$OSM_DATA_DIR/ontario/latest.json` (default `~/Code/.osm-data`). It takes about a minute.
Each zoom level covers the city boundary in `data/guelph-boundary.geojson` grown by
its own margin, from 8 km at levels 10 and 11 to 4 km at level 13, the top one (`MARGIN_KM`).
The trim step reads `js/style.js`, so rebuild the tiles after a style change.

## Running locally

Use a static file server that supports HTTP range requests (the map streams tiles from
the PMTiles file before it's saved), for example:

```sh
npx http-server -c-1 .
# open http://localhost:8080
```

Python's `http.server` doesn't support range requests, so the bike map only shows up
there once the whole file has been saved.

Opening `index.html` straight from disk won't work, because browsers block loading
the data file from `file://`.

## Tests

The browser-cache tests run in Playwright WebKit, the engine shared with Safari. They
check that streamed PMTiles range requests and offline downloads use `no-store`,
and that saving a new offline copy removes the outdated one. PMTiles responses are
mocked; this is WebKit coverage, not a test of the Safari app, iOS Safari or live hosting.

Run locally with Node.js 22. The tests start their own Node.js static server; Python
is not required.

```sh
npm ci
npx playwright install --with-deps webkit
npm run test:webkit
```

The [WebKit workflow](.github/workflows/webkit-tests.yml) runs on pushes to `main`,
pull requests and manual dispatch, using Node.js 22 inside the Playwright Docker
image. Keep the image version in sync with the Playwright version in
`package-lock.json`. The container supplies browser system dependencies;
`npx playwright install webkit` reuses its browser or downloads the matching version
if needed, without `--with-deps`.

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
chosen one has the app's map file (`guelph.pmtiles`, or `guelph.v2.pmtiles` from map format 2;
see below). The weekly build never changes the file on a published release.

To go back, run the Deploy site workflow from a release tag and name the older app or data
release. Beta shows the next version with `-dev` (`0.1.1-dev`), worked out from the
latest tag, so nothing needs bumping by hand.

### Breaking data changes

`DATA_FORMAT` says which pins (`data/*.geojson`) the app can read, `MAP_FORMAT` which base
map (tile schema and layout), and `js/formats.js` is the app's copy of both
(`node scripts/formats.mjs check` keeps them equal; CI runs it). Bump one, by exactly one,
when a change would break an app that's already on phones.

From format 2 up, everything of that kind is published under names carrying the format:

| Kind | Format 1 | Format 2 |
|---|---|---|
| Pins | `data/bike-parking.geojson` | `data/bike-parking.v2.geojson` |
| Base map manifest | `tiles/tiles.json` | `tiles/tiles.v2.json` |
| Base map release file | `guelph.pmtiles` | `guelph.v2.pmtiles` |

An app only ever fetches its own format's names, so a phone still running an older copy
never reads data it can't understand. The offline copy of the base map is saved per map
format too (`basemap-v1` for format 1, `basemap-v1-m2` for 2), and an app drops another
format's copy once its own map is online. Until 60 days after the first app release of the
new format (its GitHub release date; every deploy before that release counts as inside the
window), every deploy also publishes the newest data of the previous format under its old
names: pins from the last `data-*` release of that format, and the
last base map file of that format. After that, older apps that never updated lose the
data and fall back to the street map; the offline copy a phone already saved keeps working.

How to ship one:

1. In the pull request, bump the format file, update `js/formats.js` (and the pin names
   in `index.html` for a pin format), and label it `breaking-data`. The commit that bumps
   the file carries a trailer such as `Breaking-data: map 1 -> 2`. The Data formats check
   fails without them, and fails a labelled pull request that bumps nothing.
2. For a pin format, run `scripts/fetch-data.mjs`: it writes the new names and removes the
   old ones. For a map format, run the Build base map tiles workflow: it uploads the file
   under the new name (`guelph.v2.pmtiles`).
3. Release the app and the data together. Production refuses an app whose pin format
   doesn't match the data release, or whose map format has no file yet, and leaves the
   site as it was, so the first release fails and the second goes live. Mention the
   breaking change in both release notes.

Every library is vendored in `vendor/`, byte-identical to its npm release, so the map
loads nothing from third-party CDNs: Leaflet 1.9.4, Leaflet.markercluster 1.5.3,
MapLibre GL 5.24.0 (the last line with a plain-script build; 6.x is ES modules only),
@maplibre/maplibre-gl-leaflet 0.1.4, PMTiles 4.5.0, and Noto Sans glyphs (Latin and
punctuation ranges) from [protomaps/basemaps-assets](https://github.com/protomaps/basemaps-assets).

## Visitor stats

Visits are counted with [GoatCounter](https://www.goatcounter.com/), which keeps no
cookies and stores no personal data. The dashboard is at
[osm-guelph.goatcounter.com](https://osm-guelph.goatcounter.com/) (sign in to see it).
Each site counts under its own path, so filter by path to see one:

| Site | Path |
|---|---|
| [guelph.bike](https://guelph.bike/) | `/guelph-bike-parking/` |
| [beta.guelph.bike](https://beta.guelph.bike/) | `/beta/` |

Embedded maps, local runs and test runs aren't counted. The counter is set up near the
top of `js/map.js`.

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

- Map data © OpenStreetMap contributors, ODbL
- Street map tiles: OpenStreetMap
- Search: [Photon](https://photon.komoot.io) by Komoot
- [Leaflet](https://leafletjs.com) (BSD-2-Clause), [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster) (MIT),
  [MapLibre GL JS](https://maplibre.org) (BSD-3-Clause), [maplibre-gl-leaflet](https://github.com/maplibre/maplibre-gl-leaflet) (ISC),
  [PMTiles](https://github.com/protomaps/PMTiles) (BSD-3-Clause), [Planetiler](https://github.com/onthegomap/planetiler) (Apache-2.0, build only),
  Noto Sans (SIL Open Font License)
