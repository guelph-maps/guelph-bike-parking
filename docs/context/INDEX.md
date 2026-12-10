# Codebase Context

Guelph Bike Parking is a mobile-friendly, offline-capable bicycle parking map for Guelph, Ontario. The site uses vanilla HTML, CSS, and browser JavaScript with vendored Leaflet, MapLibre GL, and PMTiles; Node.js scripts generate OpenStreetMap GeoJSON and vector tiles, while a service worker and GitHub Actions support offline use and release-gated beta/production deployment. The package manifest supplies Playwright for tests; runtime browser libraries are vendored.

## Key commands

- Run locally: `npx http-server -c-1 .`
- Run browser tests (WebKit, Firefox, and Chromium): `npm test`
- Refresh parking data: `node scripts/fetch-data.mjs data`
- Build tiles: `PLANETILER_JAR=path/to/planetiler.jar node scripts/build-tiles.mjs [ontario.osm.pbf]`
- Publish tiles: `node scripts/publish-tiles.mjs`
- Verify the tile schema and road direction: `PLANETILER_JAR=path/to/planetiler.jar npm run test:tiles`

## Modules

| Module | Source paths | Context file | Purpose |
| --- | --- | --- | --- |
| Map application | `index.html`, `parking/index.html`, `404.html`, `robots.txt`, `sitemap.xml`, `js/{basemap,style,types,map}.js`, `css/map.css`, `icons/`, map tests | [map-application](modules/map-application.md) | Renders the map at `/` and `/parking/`, counts visits, and supplies public site metadata. |
| Embed generator | `embed/`, `embed.html`, `about/`, `js/embed*.js`, `css/site.css`, content-page tests | [embed-generator](modules/embed-generator.md) | Explains embedding, builds iframe previews and code, and provides the About page. |
| Parking data | `scripts/fetch-data.mjs`, `data/FORMAT` | [parking-data](modules/parking-data.md) | Fetches and transforms parking, boundary, and route data, while keeping the source dataset in git. |
| Basemap tiles | `scripts/build-tiles.mjs`, `scripts/publish-tiles.mjs`, `scripts/test-tiles.mjs`, `scripts/tiles/`, tile tests | [basemap-tiles](modules/basemap-tiles.md) | Builds, tests, and publishes the PMTiles cycling basemap. |
| Offline support | `sw.js` | [offline-support](modules/offline-support.md) | Caches app files, data, and visited street-map tiles. |
| Deployment | `.github/workflows/*.yml`, release scripts, Playwright config, `DATA_FORMAT`, `data/FORMAT` | [deployment](modules/deployment.md) | Publishes beta and production, and runs CI checks. |

Last refreshed at commit: e627a8fdd01ffc95258fd22e519e11aeeb175b80
