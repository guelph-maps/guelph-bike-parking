# Observed Conventions

Conventions observed in the source code, each with an example. When this file and the code disagree, the code wins.

## Naming and layout

- Browser code is grouped in plain `.js` files loaded in dependency order by the HTML entry point; Node scripts use `.mjs`. Example: [index.html](../../index.html), [fetch-data.mjs](../../scripts/fetch-data.mjs).
- Map UI classes use the `bp-` prefix, with CSS custom properties for shared colours and layout values. Example: [map.css](../../css/map.css).

## Code patterns

- Browser scripts use strict-mode IIFEs and expose shared functionality through `window` globals rather than ES module imports. Example: [basemap.js](../../js/basemap.js), [types.js](../../js/types.js).
- Data and tile scripts use native Node.js APIs and named ESM imports; Playwright is a development dependency. Example: [fetch-data.mjs](../../scripts/fetch-data.mjs), [package.json](../../package.json).
- User-facing dates and number formatting use the `en-CA` locale. Example: [map.js](../../js/map.js).

## Styling

- Map UI styles use `bp-` component classes, custom properties, and mobile/touch media queries; Leaflet's existing classes are extended for controls. Example: [map.css](../../css/map.css).

## Error handling

- Network and storage operations surface actionable state in the interface where possible; optional boundary, route, and service-worker failures do not prevent the parking map from loading. Example: [map.js](../../js/map.js), [basemap.js](../../js/basemap.js).
- Data refresh keeps existing boundary or route files when those auxiliary requests fail, while a failed parking query stops the script. Example: [fetch-data.mjs](../../scripts/fetch-data.mjs).
- Release validation fails early when an app/data ref or format marker is missing or mismatched, so the site stays on the last known-good version. Example: [build-site.sh](../../scripts/build-site.sh), [deploy.yml](../../.github/workflows/deploy.yml).

## Testing

- `npm run test:tiles` uses the same Planetiler jar as the tile build for schema examples and the Java road-direction test. Examples: [test-tiles.mjs](../../scripts/test-tiles.mjs), [schema.spec.yml](../../scripts/tiles/schema.spec.yml), [TransportationDirectionTest.java](../../tests/TransportationDirectionTest.java).
- Playwright runs the same suite in WebKit, Firefox, and Chromium; each CI workflow ensures jq is available for the draft-filter test. Examples: [playwright.config.js](../../playwright.config.js), [webkit-tests.yml](../../.github/workflows/webkit-tests.yml), [firefox-tests.yml](../../.github/workflows/firefox-tests.yml), [chromium-tests.yml](../../.github/workflows/chromium-tests.yml).
- Browser tests stub network responses with `page.route`, and serve the local site under a production or beta hostname to exercise host-dependent behaviour. Example: [map-markers.spec.js](../../tests/map-markers.spec.js), [visitor-count.spec.js](../../tests/visitor-count.spec.js).
- Deployment smoke tests curl the beta and production sites and verify expected HTML before a workflow reports success. Example: [deploy.yml](../../.github/workflows/deploy.yml).

## Build, tooling, and CI

- The README uses `npx http-server -c-1 .` for local browsing; Playwright starts its own [static server](../../tests/static-server.js).
- GitHub Actions keeps the source data in git, updates beta from `main`, and only deploys production from app/data release tags. Example: [deploy.yml](../../.github/workflows/deploy.yml), [data-refresh.yml](../../.github/workflows/data-refresh.yml), [tiles.yml](../../.github/workflows/tiles.yml).
