---
sourcePaths:
  - ".github/workflows/deploy.yml"
  - ".github/workflows/data-refresh.yml"
  - ".github/workflows/tiles.yml"
  - ".github/workflows/webkit-tests.yml"
  - ".github/workflows/firefox-tests.yml"
  - ".github/workflows/chromium-tests.yml"
  - ".github/dependabot.yml"
  - "scripts/build-site.sh"
  - "scripts/minify-js.mjs"
  - "scripts/delta-summary.mjs"
  - "scripts/get-tiles.sh"
  - "scripts/get-live-tiles.sh"
  - "scripts/tiles-changed.mjs"
  - "scripts/old-drafts.jq"
  - "scripts/mark-beta.mjs"
  - "scripts/publish-beta.sh"
  - "DATA_FORMAT"
  - "data/FORMAT"
  - "package.json"
  - "package-lock.json"
  - "playwright.config.js"
  - "tests/old-drafts.spec.js"
  - "tests/production-build.mjs"
  - "tests/static-server.js"
lastRefreshedCommit: 4bf74432330f45fe3fde9f459885cdfac48ffab9
confidence: high
confidenceReason: "Reviewed the deploy, tile and browser workflows and ran both development and minified release builds with Playwright."
---

# Deployment

## Purpose

The repository keeps the map data in git and uses GitHub Actions to publish a beta build from `main` and a production build only from release-tagged app/data combinations. The deployment pipeline validates missing refs, format compatibility, and the PMTiles base-map asset before it changes a live site, and beta publish now authenticates with a passphrase-protected SSH deploy key.

## Source paths

The module covers the GitHub Pages deployment workflows, the beta/production release logic, the build scripts and format guardrails, and the shared browser-test setup. Generated site output and vendored assets are excluded.

## Key files and public entry points

- [deploy.yml](../../../.github/workflows/deploy.yml): Beta publishes from `main`; production only runs on `v*` and `data-*` tags; beta jobs pass `BETA_DEPLOY_KEY` and `BETA_DEPLOY_KEY_PASSPHRASE` to `publish-beta.sh`, and production smoke-tests the deployed page for the app's title. Run by hand from `main` with a `pr` number, it puts that pull request on beta instead (`beta-pr-build`, `beta-pr-publish`), optionally with a base map built from the pull request (`tiles`).
- [data-refresh.yml](../../../.github/workflows/data-refresh.yml): Weekly automation refreshes parking and bike-map overlays. A parking failure blocks changes to the refresh PR but does not block the overlay report. An overlay failure leaves any existing refresh PR untouched to preserve pending overlay updates.
- [tiles.yml](../../../.github/workflows/tiles.yml): Weekly (Mondays) and manual workflow builds a draft `data-*` release with the new PMTiles asset, replaces older drafts it made (picked by `scripts/old-drafts.jq`, tested in `tests/old-drafts.spec.js`), and updates beta; a scheduled week whose tiles match the last file (`scripts/tiles-changed.mjs`) publishes nothing.
- [build-site.sh](../../../scripts/build-site.sh): Validates app/data refs and `DATA_FORMAT` / `data/FORMAT`, then assembles `_site` from the selected app and data tags, stamps `sw.js`, and publishes tiles when `build/guelph.pmtiles` exists. Later files (`robots.txt`, `sitemap.xml`, `404.html`, `parking`, `embed`, `about`) are taken only when the app ref has them.
- [minify-js.mjs](../../../scripts/minify-js.mjs) uses Terser on the selected release's `_site/js/*.js` and writes a separate source map next to each script. The production job installs the locked dependencies. Beta builds from `HEAD` skip minification.
- [production-build.mjs](../../../tests/production-build.mjs) runs with `npm run test:production`. It compares development and tagged builds of the same commit in a temporary clone, checks gzip sizes, source maps and vendor files, and runs Playwright on the release. Chromium CI runs this in addition to the source tests.
- [get-tiles.sh](../../../scripts/get-tiles.sh): Downloads the relevant `guelph.pmtiles` release asset for beta or production.
- [get-live-tiles.sh](../../../scripts/get-live-tiles.sh): Downloads the PMTiles file a site serves now, so the deploy keeps it beside the new one for pages still streaming it; failures only warn.
- [mark-beta.mjs](../../../scripts/mark-beta.mjs): Adds "(Beta)" and `noindex` to the root, legacy redirect, parking, embed, and About pages when present; drops canonical links, `robots.txt`, and `sitemap.xml`; renames the installed app; and writes a `beta.guelph.bike` `CNAME`.
- [publish-beta.sh](../../../scripts/publish-beta.sh): Checks the built site has `tiles/tiles.json`, rejects a missing or unencrypted deploy key, loads the key into `ssh-agent`, force-pushes a fresh single-commit repository to `Coehill/guelph-bike-parking-beta`, and waits for beta.guelph.bike to serve the app's title. Both beta paths use it.
- [dependabot.yml](../../../.github/dependabot.yml): Checks the GitHub Actions ecosystem weekly. Workflow actions are pinned to full commit SHAs with release comments, so updates arrive as reviewable Dependabot pull requests rather than changing mutable tags implicitly.
- [webkit-tests.yml](../../../.github/workflows/webkit-tests.yml), [firefox-tests.yml](../../../.github/workflows/firefox-tests.yml), and [chromium-tests.yml](../../../.github/workflows/chromium-tests.yml): Run the same Playwright suite per browser in the Playwright container on `main` pushes, pull requests, and manual dispatch. The WebKit workflow also runs the tile tests in a separate Java 25 job with Planetiler 0.11.2. Firefox runs headed under Xvfb for WebGL.
- The Chromium workflow also runs `npm run test:data` to verify GeoJSON transformation, refresh failure handling, and the refresh summary.
- [static-server.js](../../../tests/static-server.js) and [playwright.config.js](../../../playwright.config.js): The tests' static server listens on `127.0.0.1:4173`, serves `index.html` for paths ending in `/` (so `/parking/` works through the symlink), and answers only `GET` and `HEAD`.
- [DATA_FORMAT](../../../DATA_FORMAT): App compatibility contract used by the deployment preflight.
- [data/FORMAT](../../../data/FORMAT): Data compatibility marker used alongside the app format.

## Dependencies

- Internal: [Parking data](../modules/parking-data.md), [Basemap tiles](../modules/basemap-tiles.md), [Offline support](../modules/offline-support.md), and the [Map application](../modules/map-application.md) are all part of the release pipeline.
- External dependencies include GitHub Actions, GitHub Pages, GitHub Releases, Node.js 22, Terser, Playwright, Java 25, Planetiler, and the published PMTiles asset.
- Dependents: The pipeline publishes the [Map application](../modules/map-application.md) and the packaged site to both beta and production hosts.

## Data flow / important invariants

- Merges to `main` update the beta site; production changes only happen from release tags.
- A production release needs both an app tag such as `v0.1.0` and a data tag such as `data-2026-11-09`, and the workflow exits early if either is missing.
- Both `/` and `/parking/` use [index.html](../../../index.html). The build materializes the [source symlink](../../../parking/index.html) as a regular file for static hosts. Beta's title and `noindex` marking apply to both routes; older app refs without the route can still be built.
- [js/map.js](../../../js/map.js) picks the GoatCounter path from the hostname and route (for example `/beta.guelph.bike/parking/`), so beta stays separate without a build step. The README's "Visitor stats" section lists every path.
- A development build's stamp is the next patch version plus the last commit that touched the app files (now including `parking`), so data-only commits leave `sw.js` byte-identical. A pull request on beta appends `.pr<number>` to that stamp, giving it its own app cache.
- On release-triggered production runs, a `v*` tag selects itself as the app; data always defaults to the newest `data-*` tag by name, even when an older data release triggered the run, so publishing an old draft can't roll data back. Workflow inputs override either side for deliberate rollbacks.
- `DATA_FORMAT` and `data/FORMAT` must match exactly. A mismatch aborts the deploy and leaves the site on the last known-good release.
- Beta requires `tiles/tiles.json` inside the built site before it pushes to the beta repo, so the deploy fails clearly if the basemap is missing.
- `scripts/get-tiles.sh` chooses the most recently created matching release with a `guelph.pmtiles` asset. Production limits candidates to published data releases whose tags are at or before the selected tag, and refuses to deploy if none exists.
- Weekly drafts pin the data tag to the build commit, so publishing releases out of order cannot change the parking data selected by later app releases.
- The weekly data refresh opens or updates a PR rather than deploying directly; it closes that PR when committed and fetched data match.
- Action updates preserve the immutable SHA pin and must pass the normal workflow checks before merge; the release version comment identifies the pinned upstream release for review.
- Weekly tile builds are safe for phones because `js/basemap.js` replaces a saved base map once it is 30 days behind, when the site rolls back, or on Android Wi-Fi. Publish weekly drafts only after an app release newer than v0.1.1 is live; older apps re-download the entire archive on every file change.
- Beta publish exits early when `tiles/tiles.json` is missing, when either deploy secret is missing, or when `BETA_DEPLOY_KEY` is unencrypted.
- Beta runs share one `beta` concurrency group that cancels older runs; production's `pages` group never cancels a running release.

## Gotchas and non-obvious behaviour

- The production job's `if` checks for a `v*` or `data-*` tag, and a workflow comment says the `github-pages` environment only accepts those tags too, so a run from `main` can't reach production (environment rule inferred from that comment).
- GitHub Pages hosts one site per repository, so the beta build is pushed to a separate repository while production remains in the main repository.
- A successful `ssh-add` is not enough for beta deploy success: GitHub still rejects pushes if the public deploy key in `Coehill/guelph-bike-parking-beta` does not match the private key secret or lacks write access.
- The beta deploy is intentionally a preview of `main`, not a production release; it has no special release tag and is not meant to be a stable live environment.
- A pull request on beta lasts until the next push to `main` or the next tile build, which both redeploy `main`. The pull request's code runs only in `beta-pr-build`, which never sees the deploy key; `beta-pr-publish` pushes the uploaded site with the dispatched ref's own `publish-beta.sh`. Pull requests from forks are refused because `beta-pr-build` holds a `contents: write` token (needed to list draft releases).
- With `tiles` set, nothing goes into a data release: the pull request's base map exists only on beta, so `main`'s next beta deploy and production are unaffected.
- Data-only changes remain in git and do not trigger a new app cache name; the service worker version stamp is derived from the app ref, so app releases are the only thing that forces a fresh app download.
- The weekly build never uploads to a published release: scheduled runs warn and skip, and manual runs fail.
- Each deploy keeps the live map file under the name its `tiles.json` gives (`scripts/get-live-tiles.sh` → `build/previous/`), so pages still streaming it keep their tiles.
