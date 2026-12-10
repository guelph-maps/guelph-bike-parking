---
sourcePaths:
  - "embed/**"
  - "embed.html"
  - "about/**"
  - "js/embed.js"
  - "js/embed-redirect.js"
  - "css/site.css"
  - "tests/content-pages.spec.js"
  - ".github/ISSUE_TEMPLATE/bike-parking-correction.yml"
lastRefreshedCommit: e627a8fdd01ffc95258fd22e519e11aeeb175b80
confidence: high
confidenceReason: "Read the About and embed pages, scripts, shared styles, and tests, and checked the map's frame logic and the release file list."
---

# Embed generator

## Purpose

The embed landing page explains adding the map to a website or WordPress. The parking builder lets site owners configure a preview and copy an iframe without constructing URL parameters by hand. The About page describes the project, privacy, accessibility, contact, and credits.

## Source paths

The module covers the embed and About pages, their browser scripts, the shared content-page stylesheet, and the content-page Playwright spec. The embedded map itself is the separate [Map application](../modules/map-application.md), which does not load [site.css](../../../css/site.css).

## Key files and public entry points

- [embed/index.html](../../../embed/index.html): Landing page with installation instructions, limitations, and a link to the builder.
- [embed/parking/index.html](../../../embed/parking/index.html): Builder with breadcrumbs, options form, preview iframe, copy button and live status, and parameter reference.
- [embed.html](../../../embed.html) and [embed-redirect.js](../../../js/embed-redirect.js): Legacy address; replaces the location with `/embed/parking/`, preserving the query and fragment. A plain link works without JavaScript.
- [about/index.html](../../../about/index.html): Describes the map and its data, privacy (`#privacy`), accessibility, contact, and credits.
- [bike-parking-correction.yml](../../../.github/ISSUE_TEMPLATE/bike-parking-correction.yml): GitHub issue form linked from the About page for reporting parking corrections. GitHub serves the form from the repository's default branch.
- [embed.js](../../../js/embed.js): Reads form state, builds map query parameters, updates preview and code output, and handles copy feedback.
- [site.css](../../../css/site.css): Colour variables (`--ink`, `--muted`, `--line`, `--accent`), base body and link styles, visible `:focus-visible` outlines, and the `.site-header`, `.site-nav`, `.site-footer`, and `.footer-*` classes. Its header comment says it serves the content pages (`/embed/…`, `/about/`).
- [content-pages.spec.js](../../../tests/content-pages.spec.js): Checks responsive layout, keyboard focus, shared chrome, About navigation, beta marking, builder navigation, redirect, preview, generated code, and copying.

## Dependencies

- Internal: [Map application](../modules/map-application.md), whose URL options the generator emits and whose GoatCounter logic decides whether embedded loads are counted.
- External: Browser DOM, `URLSearchParams`, Clipboard API when available (with `document.execCommand('copy')` as a fallback), and `@playwright/test` for the spec.
- Dependents: The map's "Embed this map" links point to `/embed/parking/`. [build-site.sh](../../../scripts/build-site.sh) archives `embed/` when the app ref contains it.

## Data flow / important invariants

- `/embed/`, `/embed/parking/`, and `/about/` each have their own title, description, canonical URL, and social preview metadata. The legacy `/embed.html` page points its canonical link to `/embed/parking/`.
- Form selections become shared query parameters through `URLSearchParams`. The preview iframe uses the current origin's `/parking/`; the generated iframe uses `https://guelph.bike/parking/`. `update()` runs on form `input` and `change`, and once on load.
- Emitted parameters: `legend` (unless `closed`), `cluster=0`, `covered=1`, `basemap=street`, `routes=1`, `search=0`, and `lat`, `lng`, and `zoom` for a non-city view.
- The generated iframe always includes `title`, `style="border:0;max-width:100%;"`, `loading="lazy"`, `allow="geolocation; fullscreen"`, `allowfullscreen`, `referrerpolicy="strict-origin-when-cross-origin"`, and a height clamped to 250 to 1200 pixels (500 if blank). Width is `100%` when "Full width of the page" is checked, otherwise `800`.
- The preview iframe has `allow="geolocation; fullscreen"` but no `referrerpolicy`; its height follows the clamped value.
- Starting views are predefined as whole city, downtown (43.5446, -80.2489, zoom 16), or University of Guelph (43.5320, -80.2262, zoom 16).
- The snippet's credit link goes to the production `/parking/` without the options query.
- Header: a `guelph.bike` home link and `Site` navigation with Map (`/`), Embed (`/embed/`), and About (`/about/`). The builder marks the Embed section as current; its breadcrumb marks Bike parking as the current page.
- Footer: Privacy (`/about/#privacy`), Source code (GitHub repository), `mailto:hello@guelph.bike`, icon-only Mastodon and Bluesky links named by `aria-label`, and an OpenStreetMap copyright credit. Icons are `aria-hidden` and not focusable.

## Gotchas and non-obvious behaviour

- The generator omits default options from the URL; an empty query therefore relies on the map application's defaults.
- The builder adds `builder-preview=1` to its preview iframe only; `js/map.js` uses it to exclude the preview even without a referrer. Copied embed code and the link from the preview to the full map omit the flag. The generated `strict-origin-when-cross-origin` policy keeps the embedding site's origin in the referrer, which the map records as that site's hostname (inferred).
- Asset URLs are root-relative so nested routes load the same shared files.
- Clipboard failure (or no Clipboard API and a failed `execCommand`) selects the generated HTML and asks the user to press Ctrl+C.
