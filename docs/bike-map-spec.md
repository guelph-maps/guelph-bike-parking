# Guelph bike map specification

Phase 3 of the [site plan](site-architecture.md#7-rollout), tracked in
[#56](https://github.com/guelph-maps/guelph-bike-parking/issues/56).

People riding in Guelph can use `/map/` to see what cycling infrastructure is
available, compare trail surfaces, follow signed routes, and find bike parking.
The map describes what is mapped in OpenStreetMap, not whether a route is safe,
open, or suitable for a particular rider. It does not provide directions.
`/parking/` remains the place for rack type, capacity, and cover. `/` stays the
parking map, and existing parking embeds and URL options keep working.

## Clarifications

- `/map/` draws OpenStreetMap cycling data, fetched with queries adapted from
  the pre-existing private GitLab repository
  [`guelphbikemap`](https://gitlab.com/gcat1/guelphbikemap) and published as
  GeoJSON overlays, with the same PMTiles cycling basemap used by `/parking/`
  as the default basemap.
- If PMTiles is unavailable while online, `/map/` uses OpenStreetMap street
  tiles as a fallback without a banner. The fallback is not selectable;
  `/map/` has no basemap switcher or basemap URL option.
- The first release does not include a hazard or collision reporting link.
  Choosing a destination and getting input remain part of
  [#36](https://github.com/guelph-maps/guelph-bike-parking/issues/36).

## Data and releases

Adapt these maintained queries from the
[query directory](https://gitlab.com/gcat1/guelphbikemap/-/tree/c0077779a74fddb6995cc40d34d18ed55e8aafcd/data/osm/overpass/queries)
of [`guelphbikemap`](https://gitlab.com/gcat1/guelphbikemap), a pre-existing
private GitLab repository (access required).
Use the Guelph municipal boundary (OSM relation `7486148`), not a name search
or Overpass Turbo macros. Clip lines to the mapped city area, including
cross-boundary segments. Record the upstream revision with the adapted queries.
For contraflow tagging, follow
[OpenStreetMap's `oneway:bicycle` guidance](https://wiki.openstreetmap.org/wiki/Key:oneway:bicycle).
For lane buffers and physical separation, follow
[the buffer key](https://wiki.openstreetmap.org/wiki/Key:cycleway:buffer) and
[the separation key](https://wiki.openstreetmap.org/wiki/Key:cycleway:separation).

| Query | Adaptation for `/map/` |
| --- | --- |
| `BikeLane` | Recognize `track` and `lane` as road-side facilities, including their side-specific forms. Resolve each side independently: `cycleway:left` and `cycleway:right` take precedence over `cycleway:both`, then generic `cycleway`. Normalize side-specific legacy `opposite_lane` to `lane` and `opposite_track` to `track` before applying this precedence, so specificity wins regardless of whether the selected value is modern or legacy. For example, `cycleway:right=opposite_lane` is drawn as a right-side painted lane even when a less-specific `cycleway=track` or `cycleway:both=track` is present; the other side is resolved independently. Keep way direction and side information. For contraflow, use `oneway:bicycle=no` with regular cycleway facility tags; use `cycleway:left:oneway=-1` or `cycleway:right:oneway=-1` when the facility's direction must be stated relative to the way. Never write the deprecated `cycleway=opposite*` values to published data. A generic `cycleway=opposite_lane` or `cycleway=opposite_track` does not say which side the facility is on, so draw it along the road's centre line without a side offset, and only when no `cycleway:left`, `cycleway:right`, or `cycleway:both` value is present. `opposite` and `opposite_share_busway`, generic or side-specific, add no facility line. Cover each fallback with a test using sample OSM data. Whenever any way uses these values, the automated data-update pull request lists each one with a link to it on openstreetmap.org and the recommended modern tags, so it can be retagged. For a generic value, the suggestion notes that the side must be confirmed before retagging. Escape any text taken from OSM, such as way names, the same way the existing summary escapes mapper names. Because a refresh opens no pull request when the data is unchanged, every scheduled refresh also writes the same list to its run summary. `no`, `none`, `separate`, `shared_lane`, and `share_busway` must not add a road-side facility line. |
| `BikePath_SharedPath`, `Trail`, `Connections` | Combine separately mapped cycleways and paths where cycling is allowed. Recognize paved and unpaved surface tags. Draw a trail with an absent or unrecognized surface as unpaved, and list each such trail, with a link to it on openstreetmap.org and its raw `surface` value, in the data-update pull request and every scheduled refresh's run summary, the same way as deprecated contraflow tags, so it can be given a recognized `surface` tag. Check route members individually for access and surface rather than giving every member the relation's classification. Review the hand-picked connection and exclusion IDs as fixtures. Replace them with tags where possible, and keep any necessary, documented OSM-ID exceptions in one list. An exception must not override an explicit cycling prohibition or invent a surface beyond this unpaved default. |
| `SignedBicycleRoutes` | Include local `lcn=yes` ways and mapped `route=bicycle` or `route=mtb` relations on the `lcn`, `rcn`, `ncn`, or `icn` networks; omit explicitly unsigned routes. Drop the road and trail name exclusions. Draw signed routes as their own layer over the lane or trail they follow, rather than excluding them by name. Omit the route line from a way that has a **Bike Path/Shared Path** feature on either side, since the path already shows it. Do not infer a lane or a trail surface from route membership. Draw shared member geometry once in the route layer, retaining the route names and refs. |
| `PublicBikeRepairStation`, `PublicDrinkingFountains`, `PublicWashrooms` | Normalize nodes, ways, and relations for `amenity=bicycle_repair_station`, `drinking_water`, or `toilets` to one point per OSM element. Exclude private, no-access, and customer- or permit-only facilities. Accept outdoor drinking-water points without requiring an explicit `indoor=no`; omit explicitly indoor or non-potable points. Show known fees or restricted hours in the popup rather than implying a facility is free or always open. |

Do not copy unrelated or archived queries. Both `/map/` and `/parking/` read
`data/bike-parking.geojson` from the existing parking refresh, with no
second parking query or dataset. Both maps omit parking tagged
`access=private` or `access=no`. Keep the existing parking and
`data/cycle-routes.geojson` contracts and refresh rules; the bike map's richer
route rules are separate from the parking map's optional route overlay.

For buffers, use `cycleway:buffer` for a general buffer and
`cycleway:left:buffer`, `cycleway:right:buffer`, or `cycleway:both:buffer`
for side-specific buffers. Documented values are `yes`, `no`, or a numeric
width (metres by default when no unit is specified); a buffer does not
identify physical protection. Use
`cycleway:separation` and its side-specific forms for physical separation;
multiple separation materials may be semicolon-separated. Replace the
upstream query's undocumented `cycleway=buffer` predicate and its
`cycleway:buffer=left/right/both` predicate with facility-tag queries and
documented buffer keys. The checked-in Guelph extract contains 73 features
with those latter legacy values, all of which also have a lane facility tag.
Do not use the legacy values to infer facility type, side, or physical
protection. If any compatibility handling is retained for another data
field, cover it with explicit fixtures and flag the values for OSM cleanup.

Publish separate, reviewable GeoJSON for bike infrastructure, signed routes,
and amenities under `data/`. Use stable OSM element identifiers,
deterministic feature ordering, one feature per line, and source, date, and
ODbL attribution. A refresh with an invalid response or unexpectedly empty
results must report the problem and retain the last good data, not publish an
outage as a removal. Browsers load the published files, never live Overpass
queries. The PMTiles style on `/map/` supplies geographic context without
redrawing the overlay's cycling lines or amenity symbols and labels. Do not
highlight bike shops on `/map/` in this release. The parking map's basemap
style is unchanged.

The bike-map files and their feature properties are:

| File in `data/` | Geometry and properties |
| --- | --- |
| `bike-infrastructure.geojson` | `LineString` or `MultiLineString`; `category` is `bike-path`, `painted-lane`, `trail`, or `connection`; `surface` is `paved`, `unpaved`, or `unknown`; trails are always `paved` or `unpaved`. Road facilities also have `facility` (`lane` or `track`) and `side` (`left`, `right`, or `centre`), relative to the coordinate order. Optional `buffer` preserves the most specific valid buffer value as a string without affecting classification. Optional `oneway` describes the facility direction; optional `bicycleOneway` records the way's bicycle-specific one-way tag. |
| `bike-signed-routes.geojson` | `LineString` or `MultiLineString`; one feature per way, omitting ways with a `bike-path` feature. `routes` lists the matching relations with `osm`, `network`, and any `name` or `ref`. A way tagged `lcn=yes` also has `local: true` and its own `name` and `ref` when available. |
| `bike-amenities.geojson` | `Point`; `amenity` is `bicycle_repair_station`, `drinking_water`, or `toilets`. Features include known `name`, `fee`, and `opening_hours`. |

Every feature has an `osm` property such as `way/123`. Its GeoJSON `id` is
that identifier, with a side suffix when the feature describes a road-side
facility (for example, `way/123/right`).

**Keep `DATA_FORMAT` and `data/FORMAT` at `1`; no `breaking-data` label.**
Existing files and their meanings are unchanged. An old app can use the new
data release; the new app can use an older data release with new layers marked
unavailable. Pair the first `/map/` release with data containing the new files
and verify that pair on beta. A missing new file must not block service worker
installation or take down `/parking/`.

## Map layers and key

Show lanes and tracks, paths, trails, connections, signed routes, parking,
bike repair stations, drinking water, and washrooms by default. Do not
highlight roads solely because cycling is permitted. Infrastructure is
classified from access and facility tags: exclude ways explicitly prohibited
to bicycles, and exclude private or no-access ways unless a bicycle-specific
tag permits cycling. A road-side track explicitly tagged with
`cycleway=track`, `cycleway:left=track`, `cycleway:right=track`, or
`cycleway:both=track` is drawn as **Bike Path/Shared Path** on its mapped
side. A lane is also drawn that way when `cycleway:separation`,
`cycleway:left:separation`, `cycleway:right:separation`, or
`cycleway:both:separation` includes `kerb`, which is treated as a proxy for
a concrete barrier even though the tag does not record material. Every other
lane, including one separated only by paint,
a buffer, or values such as `flex_post`, `bollard`, or `jersey_barrier`, is a
**Painted Bike Lane**. `jersey_barrier` does not qualify because jersey
barriers are often plastic. Resolve
separation per side using the facility-tag order above, and
treat semicolon-separated values as a list, so `kerb;flex_post` counts as a
concrete barrier. On-road
`cycleway=separate`, `cycleway:left=separate`, `cycleway:right=separate`, and
`cycleway:both=separate` indicate separate geometry: do not draw a second
line on the road, and include the separately mapped cycleway once.
Classify that path by its own access and surface tags; proximity alone does
not identify a separate way. Draw each piece of infrastructure in only one
category; a signed route is a separate designation and can overlap any
category except **Bike Path/Shared Path**, where only the path is drawn. For eligible ways matched by more than one of the adapted
`Connections`, `BikePath_SharedPath`, and `Trail` queries, use the first
matching category in that order: **Connection**, **Bike Path/Shared Path**,
then **Trail**. Keep the way's own surface classification in each case.

| Key label | Visible cue, independent of colour |
| --- | --- |
| Bike Path/Shared Path | Solid line with a thin contrasting casing for separately mapped cycleways, shared paths, road-side cycle tracks, and lanes behind concrete barriers. Offset road-side facilities to the mapped side. |
| Painted Bike Lane | Thin solid line offset to the mapped side of the road. |
| Trail | Show labelled surface samples under this entry: continuous single stroke for paved and dotted for unpaved, which includes trails with no recognized surface. |
| Signed Bike Route | Round, white-ringed dots spaced along the route (smaller, unringed, and beneath the infrastructure at zoom 14 and below), distinct from the infrastructure strokes. Where they overlap, keep the underlying facility style visible. Not drawn on ways with a Bike Path/Shared Path. Ways that share an end are drawn as one continuous line, so the dots stay evenly spaced through junctions instead of bunching where ways meet. |
| Connection | Thin dashed line for short links between streets or paths, less prominent than a signed route. |
| City boundary | Short-dashed teal outline with no fill, beneath cycling overlays at zoom 14 and below. The outline is for reference and does not clip routes. |
| Bike parking | Use the same simple icon for every parking location on `/map/`, with no variations or badges for rack type, capacity, or cover. Cluster nearby markers, as `/parking/` does by default; clusters show the parking icon with a count badge and likewise do not vary by rack type. A labelled checkbox, checked by default, toggles both markers and clusters. |
| Bike repair stations | Wrench icon with a shape distinct from the other point icons. Labelled checkbox, checked by default. |
| Drinking water | Dripping-faucet icon with a shape distinct from the other point icons. Labelled checkbox, checked by default. |
| Washrooms | Washroom icon with a shape distinct from the other point icons. Labelled checkbox, checked by default. |

Use a labelled, collapsible **Map key** in the upper-right corner, matching
the parking map's panel layout on wide screens. On narrow screens, place
the key below search so both remain visible. Show map symbols and parking
and amenities side by side on short, wide screens, and stack them otherwise.
Trail surfaces and amenity controls are collapsed by default on phones;
the parking checkbox remains visible when the key opens. The key's line and
icon samples match the map, including single and grouped parking. The parking
and amenity checkboxes each affect only their own layer. A failed layer reports that it is
unavailable rather than appearing empty. Layer changes are local to the
page; they do not change the URL or carry over to the other map.

At city scale (zoom 14 and below), parking clusters group markers over a wider
area, and every marker drops its white bubble so the cycling network stays
visible. Amenities are small black symbols, and single and clustered parking
are a small black circled P, all with a thin white outline for contrast.
Cluster count badges are hidden at this scale, but each cluster's accessible
name still gives its count. Markers keep their full-size tap targets. When
zooming in, markers return to the dark glyph on white, and clusters show their
count badge again.

At the same scale, bike paths, painted lanes, and trails lead: signed routes
draw beneath them as smaller dots without their white ring. Above zoom 14,
signed routes return to full-size ringed dots drawn over the infrastructure.

Where lines cross, the higher-priority line draws on top: Bike Path/Shared
Path, then Painted Bike Lane, then Trail, then Signed Bike Route, then
Connection. Close up, signed-route dots still sit over the lane or trail they
follow, since they mark the same street. Road-side lines that end at a
crossing street stop where they touch that street's nearest line, with no gap
and without running through to its centreline. Every white casing in a layer
sits beneath all of that layer's strokes, so joined segments show no seams.
Lines that carry straight on, or turn a corner onto a single continuing way,
are not shortened.

Street, place, park, and waterway names from the cycling basemap draw above
every cycling line, including signed-route dots, but beneath markers and
clusters. A second, transparent MapLibre layer renders only these names, and
the basemap beneath the overlays omits them. When the map falls back to
OpenStreetMap raster tiles, whose names are part of each tile, the names stay
beneath the overlays.

Markers and clusters have accessible names. A parking marker opens a popup
with **Details on the parking map**, matching the amenity popups'
**Details on OpenStreetMap** link. The link centres `/parking/` on the marker at
zoom 18 or the current zoom if closer, using `#zoom/lat/lng` and no filters.
Keep the existing rack-type icons, filters, popups, and clustering on
`/parking/` unchanged.

Both maps use the same city boundary styling and zoom cutoff. On `/parking/`,
the layer selector remembers the boundary checkbox choice while zoomed in.

## Navigation, phone layout, and keyboard

- Use the parking map's magnifier-and-input format for `/map/` place search,
  backed by the existing Photon search. Both maps use the same dark icons
  and 44px bottom-right buttons for zoom, locate, and fullscreen. Match
  that styling on `/parking/`'s layer selector; do not add one to `/map/`.
- On standalone maps, show **Bike map** and **Bike parking** as real links in
  a navigation group named **Maps**. Mark the current map with
  `aria-current="page"`. Treat `/` as the parking map while it is an alias.
  A switch uses the live centre and zoom in `#zoom/lat/lng`, even when the
  visitor hasn't moved the map. Do not copy map-specific options or filters.
- Put the switcher by the search box on desktop and above it on phones. Make
  its targets at least 44 by 44 CSS pixels. Start with the key open on
  standalone desktop and collapsed on phones and in the compact embed.
  With the key open, visitors must still be able to see and operate the
  switcher, zoom controls, and attribution on narrow or short screens.
- Target WCAG 2.2 AA. Text meets 4.5:1 contrast and controls and meaningful
  map symbols meet 3:1 non-text contrast against adjacent map backgrounds.
  Check line samples and the map in greyscale. Use visible focus, descriptive
  names, and a logical Tab order. Keyboard users
  can pan and zoom, toggle the key and each visible checkbox, open and close
  parking and amenity popups, and follow their links. Escape closes a popup
  and returns focus to its trigger; Tab can always leave the map.

## Embed URL contract

`/embed/map/` has a live preview and copyable iframe code targeting `/map/`.
Add a Bike map card to `/embed/` without changing parking code. Reuse the
parking builder's sizing, iframe permissions, referrer policy, and fallback
link conventions. The iframe title names the bike map. Its preview uses the
current site and is excluded from analytics; copied code uses production.

| URL option on `/map/` | Initial behaviour |
| --- | --- |
| `lat`, `lng`, `zoom`, or `#zoom/lat/lng` | Start at the given view; a valid query coordinate pair wins and defaults to zoom 16 if no valid zoom is given. Otherwise use the valid fragment, or fit Guelph if neither is valid. Clamp a valid zoom to the supported range. |
| `legend=open` / `closed` / `0` | Open, collapse, or hide the key, including its checkboxes. Hidden checkboxes do not prevent URL-selected layers from showing. |
| `repair`, `water`, `washrooms` = `0` / `1` | Start the named amenity layer off with `0` or on with `1`; omit the parameter for on. |
| `search=0` | Hide address and place search. |
| `embed=1` / `0` | Force compact layout on or off; without an override, an iframe starts compact. |

Ignore unknown options and unsupported values. Published options may be
added to, never renamed or removed. Parking-only options such as `types`,
`covered`, `cluster`, and `basemap` do not affect `/map/`. No iframe shows the switcher,
even with `embed=0`. The **Open full bike map** link carries the initial view
and options to `/map/` in a new tab, dropping `embed` and the internal preview
flag. In compact mode, the map does not capture scroll-wheel zoom until
click or keyboard focus.

## Offline and loading

Use the same saved PMTiles archive for both standalone maps. If it is
unavailable while online, use OpenStreetMap street tiles as a fallback; do not
offer a basemap selector or basemap URL option on `/map/`. Once the app,
archive, and published map data have been saved, visitors can reopen either
map, pan and zoom within coverage, toggle amenities, and follow parking links
without a connection. Cache all amenity data for offline use, even layers
the visitor has turned off. Use saved data immediately
and refresh it in the background; an unavailable source must not delay
drawing the saved map. Respect the browser's data-saving setting for
automatic basemap downloads. As on `/parking/`, start the automatic archive
save only after the page has loaded and the basemap has drawn its first view,
waiting at most 15 seconds, so the download does not slow the first view.
Saving or removing the copy by hand while waiting cancels the automatic save.

If the connection is unavailable and the archive or a layer was never
saved, say which content is missing and keep the available content usable.
Online address search is not required offline. Iframes stream basemap tiles
and do not automatically save the whole archive or promise offline use.

## Acceptance and follow-up

Before the phase 3 release, verify on beta:

1. Check fixtures for side-specific lane and separation precedence,
   `oneway:bicycle=no`, `cycleway:left:oneway=-1`, and
   `cycleway:right:oneway=-1`, and buffered paint versus physical
   `cycleway:separation`. Confirm a road-side `track` and a lane with
   `kerb;flex_post` draw as **Bike Path/Shared Path** on their mapped side,
   while a lane with only `flex_post`, `jersey_barrier`, or a buffer draws as
   **Painted Bike Lane**. Confirm each `cycleway=opposite*` fallback, generic and
   side-specific, draws as specified: a side-specific legacy value is
   normalized before precedence (for example, `cycleway:right=opposite_lane`
   overrides generic `cycleway=track` on the right, while the left resolves
   independently); a generic legacy value draws along the centre line only
   when no `cycleway:left`, `cycleway:right`, or `cycleway:both` value exists;
   both the data-update pull request and the unchanged-data refresh run
   summary list each affected way. Confirm legacy
   `cycleway:buffer=left/right/both` values do not determine facility type,
   side, or protection. Check a road tagged
   `cycleway=separate` with a separately mapped path (no road-line duplicate,
   path included once and classified from its own tags), overlapping route
   relations, a boundary-crossing trail, a trail with a missing surface (drawn as
   unpaved and listed in the refresh summary), and restricted
   amenities. Check that a sharrow-only street adds no bike-lane line but
   can still show a signed route if it qualifies, and that a signed route on a
   bike path draws only the path. Check that a connection
   also matched by a path or trail query
   is drawn once, as **Connection**. Check that a failed refresh retains the
   last good files.
2. Compare the key to the drawn styles in colour and greyscale. At
   320 CSS pixels wide and on a short landscape phone, open the key and
   use the zoom controls and switcher. With only the keyboard, exercise
   the controls and a parking popup, including focus return.
3. Switch maps after panning and zooming and confirm the viewport is
   preserved but the filters are not. Check that racks of different types,
   capacities, and cover use the same icon on `/map/`, and that nearby
   markers cluster and separate as you zoom. Follow a parking
   marker to the corresponding location on `/parking/` and confirm the
   parking map still uses its existing rack-type icons.
4. Load a cold standalone map and embed on beta in Chrome, first with no
   network throttling and then with the Slow 4G profile. A cold load uses a
   new private window with no saved map data or service worker. Take the
   median of five cold loads for each timing, measured from navigation start.
   The new bike-map GeoJSON files total no more than 250 KB gzip-compressed
   and 2 MB uncompressed. With no network throttling, the basemap is visible
   within 3 seconds. With the Slow 4G profile, cycling lines are visible
   within 5 seconds, and the basemap is visible no later than the `/parking/`
   basemap on beta deployed from `main`. For `/parking/`, measure
   the time from navigation start until the basemap and the parking markers
   or clusters are visible with the Slow 4G profile, first on beta deployed
   from `main` and then with the phase 3 pull request deployed to beta, on the
   same computer. The pull request's median may be no more than 10% slower.
   Then verify the saved standalone map and
   all three amenity layers with networking disabled, including a layer that
   was off while online. Test without saved data and with an older data
   release for a clear partial-data state and working parking map.
5. Check that the embed preview matches the generated options, that the
   copied iframe opens `/map/`, and that legacy parking addresses and embeds
   still behave as before.

After this spec merges, open one issue per item in
[milestone 3](https://github.com/guelph-maps/guelph-bike-parking/milestone/3),
each labelled `bike-map` and scoped to one pull request:

1. Adapt the queries and publish the validated GeoJSON without changing parking data.
2. Build `/map/`, including the layers, key, URL parsing, and offline behaviour.
3. Add the same-view map switcher to the standalone maps.
4. Link the bike map's parking markers to the detailed parking map.
5. Add `/embed/map/` and its card on `/embed/`.
