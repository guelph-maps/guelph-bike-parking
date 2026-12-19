# guelph.bike site plan

Planned structure for guelph.bike as it grows from one map to several. Written
2026-12-01 against `main` at `99f19c2`; check the current code before building
any part of it.

## Decisions

| Topic | Decision |
| --- | --- |
| Purpose | Free cycling maps of Guelph from OpenStreetMap, made by a few local riders. Not a business, and not an official City of Guelph map. |
| Maps | **Bike map** at `/map/`: lanes, trails and signed routes, using Overpass queries adapted from the pre-existing private GitLab repository [`guelphbikemap`](https://gitlab.com/gcat1/guelphbikemap). **Bike parking** at `/parking/`: rack type, capacity and cover. |
| Bike map layers | On by default: lanes, trails, routes, parking (one simple icon), bike repair stations, drinking water, and washrooms. Each amenity can be switched off. |
| `/` | Shows the parking map until the bike map is finished and embeds have moved off `/`; then shows the bike map. |
| Embed pages | `/embed/` explains embedding and links to one page per map: `/embed/parking/` now, `/embed/map/` later. |
| Embeds | GORBA, Guelph Cycling Club and GCAT all point at `/parking/`. |
| Contact | hello@guelph.bike and official Mastodon and Bluesky links in the content-page footer. |
| Analytics | GoatCounter, counting embedded loads anonymously. Organizations can later tell us they use the map. |
| Hosting | One repository. Keep the site portable so it can leave GitHub Pages later. |

## Current state that affects the plan

- Merges to `main` publish to beta.guelph.bike; the live site changes only on a
  release tag.
- [scripts/build-site.sh](../scripts/build-site.sh) publishes only the files it
  lists, so new folders (`parking/`, `embed/`, `about/`, later `map/`) must be
  added there.
- [js/embed.js](../js/embed.js) builds the embed address from its own location
  (`new URL('./', location.href)`). Once it moves to `/embed/parking/`, it must
  point at `/parking/` explicitly.
- [js/map.js](../js/map.js) counts every page under one fixed path (`countAs`)
  and skips counting inside iframes.
- [sitemap.xml](../sitemap.xml), the canonical link, the social preview tags and
  the structured data in [index.html](../index.html) name `/` or `/embed.html`.

## 1. Page hierarchy (final state)

```
guelph.bike/                    Bike map (shows the parking map until the bike map is finished)
├── /map/                       Bike map: lanes, trails, routes, parking, repair stations, water, washrooms
├── /parking/                   Bike parking: rack type, capacity, cover
├── /embed/                     How to embed; one card per map; "let us know you're using it"
│   ├── /embed/parking/         Options, preview and code for the parking map
│   └── /embed/map/             Options, preview and code for the bike map (later)
├── /about/                     About, data, used by, privacy, accessibility, contact, credits
└── /404.html                   Not-found page (already exists)
```

## 2. Visual sitemap

```mermaid
graph TD
  subgraph Maps ["Map pages: full screen, two-tab switcher"]
    ROOT["/ (default map)"]
    MAP["/map/"]
    PARK["/parking/"]
  end
  subgraph Content ["Content pages: header Map · Embed · About"]
    EMB["/embed/"]
    EMBP["/embed/parking/"]
    EMBM["/embed/map/ (later)"]
    ABOUT["/about/"]
  end
  ROOT --- MAP
  MAP <-- "switcher, same view" --> PARK
  MAP -- "parking pop-up: rack details" --> PARK
  PARK -- "Embed this map" --> EMBP
  MAP -- "Embed this map" --> EMBM
  EMB --> EMBP
  EMB --> EMBM
  MAP -- "map's About dialog" --> ABOUT
  PARK -- "map's About dialog" --> ABOUT
  ABOUT --> EMB
  ORGS["GORBA, GCC, GCAT iframes"] -- "src=/parking/?…" --> PARK
```

## 3. URL table

| Page | URL | Linked from | Where it's linked | Priority |
| --- | --- | --- | --- | --- |
| Default map | `/` | Site name on every page | Logo | High |
| Bike map | `/map/` | Switcher, `/about/`, `/embed/` | Map switcher | High |
| Bike parking | `/parking/` | Switcher, bike-map parking pop-ups, embeds | Map switcher | High |
| Embed (start) | `/embed/` | Content-page header, `/about/` | Header | High |
| Embed: parking | `/embed/parking/` | "Embed this map" on `/parking/`, `/embed/` | Map menu | High |
| Embed: bike map | `/embed/map/` | "Embed this map" on `/map/`, `/embed/` | Map menu | Medium (later) |
| About | `/about/` | Maps' About dialogs, content-page header | Header | Medium |
| Privacy | `/about/#privacy` | Content-page footer, `/embed/` | Footer | Medium |

Old addresses to keep working:

| Old address | What happens |
| --- | --- |
| `/embed.html` | Redirects to `/embed/parking/`. |
| `/?…options` and `/#zoom/lat/lng` | Keep working. After `/` becomes the bike map, forward these to `/parking/` with options and position, for a transition period. This applies only when the page is loaded inside an iframe or uses parking-only options (`types`, `covered`, `cluster`). |
| `guelph-maps.github.io/guelph-bike-parking/` | Already redirects (in `js/map.js`); keep it. |

URL style:

- Lower case, with hyphens between words.
- Every page address ends in a slash (`/parking/`, not `/parking`).
- Redirects keep any `?options` and `#position`.
- GitHub Pages can't do server redirects, so use small redirect pages with a
  canonical link until hosting changes.

## 4. Navigation

**Map pages (`/`, `/map/`, `/parking/`):** the map stays full-screen with no
header bar.

- **Switcher:** two tabs, "Bike map | Bike parking", as real links grouped and
  labelled "Maps". Mark the current map as selected, use text labels, and make
  touch targets at least 44 px.
- **Placement:** next to the search box at top-left on desktop; a slim row above
  the search box on phones. Test it with the key open on a small phone.
- **Same view:** switching keeps the current `#zoom/lat/lng`, but not filters,
  since those differ between the maps.
- **Map menu:** About, Embed this map, Fix data in OpenStreetMap, Source code,
  version, and Clear cache & reload.
- **When embedded:** no switcher; keep the "open full map ↗" link, pointing at
  that map's own address.
- **With 4 or more maps:** replace the tabs with a single "Maps" menu button. The
  URLs stay the same.

**Content pages (`/embed/…`, `/about/`):**

- **Header:** "guelph.bike" (links to `/`), then Map · Embed · About.
- **Footer:** OpenStreetMap credit (required by its licence), hello@guelph.bike,
  Privacy, Source code, [Mastodon](https://mastodon.social/@guelph.bike@bsky.brid.gy),
  and [Bluesky](https://bsky.app/profile/guelph.bike).
- **Breadcrumbs:** only on the per-map embed pages, e.g. "Embed › Bike parking".

**Installed app:** one app covers both maps.

- Keep `start_url` as `/`, and add an explicit `id` to the manifest so phones
  that already installed it keep recognizing it.
- Rename the app to guelph.bike when `/` becomes the bike map.
- Add `shortcuts` so long-pressing the app icon offers Bike map and Bike parking.

## 5. Links between pages

| From | To | How |
| --- | --- | --- |
| Bike map parking pop-up | `/parking/` | "Rack type and details on the parking map", opening at the same spot |
| Each map | Its embed page | "Embed this map" |
| Each map's About dialog | `/about/` | "About guelph.bike →" |
| `/embed/` | Each map's embed page | One card per map |
| `/about/` | `/embed/` | Mention that organizations can use the maps |
| Each map's pop-ups | OpenStreetMap | "Details / fix" (existing) |

Every new page is reachable from the header, the switcher or a map menu, and is
listed in `sitemap.xml`. Link text says where it goes ("Embed the bike parking
map"), not "click here".

### What goes on `/about/`

1. What guelph.bike is: a few local riders, free, not official City of Guelph
   maps.
2. The maps, with a line and a link each.
3. Data: OpenStreetMap, how often it refreshes, how to fix things.
4. Used by: GORBA, Guelph Cycling Club, GCAT (names and links only, with their
   permission). Describe them as organizations that use guelph.bike maps, not
   partners.
5. Privacy (`#privacy`).
6. Accessibility: aiming for WCAG 2.2 AA; report barriers to hello@guelph.bike.
7. Contact.
8. Credits and licences.

The in-map About dialog stays as help for that map. It keeps the offline
controls and links to `/about/`.

## 6. Embeds and analytics

- **The URL options are a public promise.** Add new ones but never rename or
  remove one, and ignore options a map doesn't recognize. Each map has its own
  list.
- **Embed code:** the iframe points at `/parking/` or `/map/`, with a `title`
  naming the map. Keep `allow="geolocation; fullscreen"` and the existing
  referrer setting (`strict-origin-when-cross-origin`).
- **Counting:**
  - Count each map at its own page path and tag whether it was embedded; beta
    keeps its own `/beta/` path.
  - Record only the embedding site's domain, which the referrer setting already
    limits it to.
  - Some browsers leave the referrer out, so attribution will be incomplete.
  - Use no cookies or identifiers, and make sure the counter can't delay or
    break the map.
  - Check GoatCounter's settings before calling it anonymous on `/about/`.
- **Releases reach every embedding site at once.** Merges deploy to beta first.
  Before tagging a production release, check `/parking/` loaded inside an
  iframe.
- **Shared services:** address search (Photon) and OpenStreetMap's street map
  have fair-use policies. Default embeds to the bike base map.
- **Offline:** embedded maps load tiles as needed instead of saving the whole
  map, so "works offline" applies to the full site only. Say so on `/embed/`.

## 7. Rollout

**Phase 1: give parking its own address.**

- Changes:
  - Serve the parking map at `/parking/`, leaving `/` unchanged.
  - Move the generator to `/embed/parking/`, add `/embed/`, and redirect
    `/embed.html`.
  - Add `/about/`.
  - Use `/parking/` as the canonical, structured-data, and social preview URL
    for both parking map addresses. List `/parking/`, `/embed/`,
    `/embed/parking/`, and `/about/` in `sitemap.xml`; omit the duplicate `/`
    and the legacy `/embed.html` redirect.
  - Count each page separately, and count embeds.
- Files:
  - `index.html`; new `parking/`, `embed/` and `about/` folders;
  - `js/embed.js` and `js/map.js`;
  - `sw.js`, the list of saved files;
  - `scripts/build-site.sh`, the build list;
  - `sitemap.xml` and `manifest.webmanifest`;
  - tests.
- Done when: checked on beta, then released with a tag.

**Phase 2: move the embeds.**

- Email the maintainer for GORBA and Guelph Cycling Club; give GCAT `/parking/`
  from the start; ask all three about being listed.
- Done when: both sites load `/parking/`, and GoatCounter shows embedded loads
  at `/` dropping to zero.

**Phase 3: build the bike map.**

- Follow the [bike map specification](bike-map-spec.md) for `/map/`, its
  data and default layers, `/embed/map/`, the switcher, and the parking
  pop-up link.
- Done when: checked on beta.

**Phase 4: change the homepage.**

- `/` shows the bike map. Forward old-style parking addresses to `/parking/`,
  rename the app and add shortcuts, and update the 404 page wording.
- Files: `index.html`, `manifest.webmanifest`, `404.html`, `sitemap.xml`.
- Done when: released with a tag, and old parking addresses still work.

**Tracking:** each phase is a
[GitHub milestone](https://github.com/guelph-maps/guelph-bike-parking/milestones).
Phases 1 and 2 have their issues. Phases 3 and 4 don't yet:

- Phase 3 starts with the bike map specification
  ([#56](https://github.com/guelph-maps/guelph-bike-parking/issues/56)). Once
  it's merged, open one issue per piece in milestone 3, labelled `bike-map`.
- Phase 4 is a single checklist
  ([#57](https://github.com/guelph-maps/guelph-bike-parking/issues/57)). When
  its work starts, after
  [#55](https://github.com/guelph-maps/guelph-bike-parking/issues/55) closes
  and milestone 3 is released, split out issues in milestone 4 for anything
  that needs its own pull request.

**Hosting portability (any time):**

- Use addresses that start at the site root (`/vendor/…`) rather than relative
  ones (`../vendor/…`), so pages work at any depth.
- Keep redirects in one list that can become the new host's redirect rules.
- A replacement host needs a custom domain, HTTPS and redirects. It also needs
  range requests, because the map file is downloaded in pieces, plus caching
  control and permission for other sites to embed the map.

## 8. Still to check before building

1. That parking pages, embeds and data still work at `/parking/`, including the
   tests and the service worker.
2. How GoatCounter collects and keeps data, and how the referrer appears in
   practice.
3. That changing the manifest's `start_url` or `id` doesn't break apps already
   installed on Android and iOS.
4. That each privacy claim (Photon, OpenStreetMap tiles, location, saved
   storage) matches the code.
5. Permission from GORBA, Guelph Cycling Club and GCAT to be listed.
6. That we can send email as hello@guelph.bike, not just receive it.
