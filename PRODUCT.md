# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **People cycling in Guelph** who need a suitable place to lock their bike, often on a phone with a patchy signal.
- **Organizations that put the maps on their own websites:** cycling advocacy groups, bike clubs and bike shops. The Guelph Off-Road Bicycling Association (GORBA) and the Guelph Cycling Club embed the parking map today; GCAT, a Guelph active transportation advocacy group, is next. They need maps that are easy to embed, keep working, and that they can trust.
- **OpenStreetMap contributors** who fix and add the data the maps show.

## Product Purpose

guelph.bike offers free cycling maps of Guelph, Ontario, built from OpenStreetMap data, as a service to the community. It is made by a few local riders; it is not a business, sells nothing, and is not an official City of Guelph map.

The first map is bike parking: it shows where public parking is, the rack type, how many spaces it has, and whether it's covered, including offline. A general bike map (lanes, trails, signed routes, with optional repair stations, drinking water and washrooms) is planned.

Success means riders find suitable parking and routes, and local organizations rely on the maps on their own sites.

## Operating Context

- The map opens straight away at guelph.bike, full screen and mobile-friendly, and can be installed as an app.
- Organizations embed the maps with an `<iframe>`; inside one, the map switches to a compact layout.
- Data comes from OpenStreetMap and is refreshed weekly. Every location links to OpenStreetMap so people can correct it there.
- Merges to `main` publish to beta.guelph.bike; the live site changes only on a release tag.
- Public contact will be hello@guelph.bike (being set up).

## Capabilities and Constraints

- Keep the site lightweight, usable offline, and embeddable.
- Preserve OpenStreetMap data and its attribution.
- Each map gets a permanent address (`/parking/`, then `/map/`; see the site plan). Embed addresses and URL options are a public promise: add new options, never rename or remove one.
- Map libraries are vendored rather than loaded from CDNs; the GoatCounter visit counter is the only third-party script.
- Hosted on GitHub Pages for now; keep the site portable to another static host.
- Use Canadian English.

## Brand Commitments

- Name: guelph.bike.
- Describe embedding organizations as organizations that use guelph.bike maps, not partners, and name them publicly only with their permission.

## Evidence on Hand

- [README.md](README.md) describes the map, data, embedding and offline use.
- [docs/site-architecture.md](docs/site-architecture.md) is the plan for pages, addresses, navigation and rollout.
- [index.html](index.html) holds the map entry point and its explanatory copy.
- [data/bike-parking.geojson](data/bike-parking.geojson) is the parking data the map shows.
- No user research, testimonials or usage figures exist yet; don't invent them.

## Product Principles

- Help cyclists find suitable public parking and, later, good routes.
- Make rack type, capacity and cover easy to understand.
- Keep the maps useful on phones and without a signal.
- Make embedding easy and dependable for local organizations.
- Keep it lightweight and accessible.

## Accessibility & Inclusion

Aim for WCAG 2.2 AA, including on phones and inside embeds.
