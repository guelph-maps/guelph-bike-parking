---
sourcePaths:
  - "embed.html"
  - "js/embed.js"
  - "css/site.css"
  - "tests/content-pages.spec.js"
lastRefreshedCommit: 8786a049c86f918fe1752f9f8903f31fe58e54f5
confidence: high
confidenceReason: "Read the embed page, its script, the shared content-page stylesheet, and its Playwright spec in full, and checked the map's GoatCounter frame logic and build file list; the hosting layout behind the map URL base is inferred."
---

# Embed generator

## Purpose

The embed page lets site owners configure a preview and copy an iframe for the Guelph bike-parking map. It exposes common map options without requiring users to construct URL parameters by hand. It is also the first content page to use the shared site header, footer, and stylesheet.

## Source paths

The module covers the standalone embed page, its browser script, the shared content-page stylesheet, and the content-page Playwright spec. The embedded map itself is the separate [Map application](../modules/map-application.md); map pages deliberately don't load [site.css](../../../css/site.css).

## Key files and public entry points

- [embed.html](../../../embed.html): Defines the shared header, the options form, preview iframe, generated-code field, copy button with a polite live status, parameter reference table, and shared footer. Page-specific styles stay inline; base styles come from `/css/site.css`.
- [embed.js](../../../js/embed.js): Reads form state, builds map query parameters, updates preview and code output, and handles copy feedback.
- [site.css](../../../css/site.css): Colour variables (`--ink`, `--muted`, `--line`, `--accent`), base body and link styles, visible `:focus-visible` outlines, and the `.site-header`, `.site-nav`, `.site-footer`, and `.footer-*` classes. Its header comment says it serves the content pages (`/embed/…`, `/about/`).
- [content-pages.spec.js](../../../tests/content-pages.spec.js): Checks the header and footer links and accessible names, footer layout (one row at 960 px, two rows at 390 px), keyboard focus order and outlines at 320 px, 44 px icon targets, and that `/` and `/parking/` have no header, footer, or `site.css`.

## Dependencies

- Internal: [Map application](../modules/map-application.md), whose URL options the generator emits and whose GoatCounter logic decides whether embedded loads are counted.
- External: Browser DOM, `URLSearchParams`, Clipboard API when available (with `document.execCommand('copy')` as a fallback), and `@playwright/test` for the spec.
- Dependents: None import it. The map links to `/embed.html` ("Embed this map"), and `scripts/build-site.sh` lists `embed.html` and `css` among its app files.

## Data flow / important invariants

- Form selections become query parameters on the map URL base using `URLSearchParams`, then the preview iframe `src` (only when it changed) and the textarea code sample are refreshed. `update()` runs on every form `input` and `change` event and once on load.
- Emitted parameters: `legend` (unless `closed`), `cluster=0`, `covered=1`, `basemap=street`, `routes=1`, `search=0`, and `lat`, `lng`, and `zoom` for a non-city view.
- The generated iframe always includes `title`, `style="border:0;max-width:100%;"`, `loading="lazy"`, `allow="geolocation; fullscreen"`, `allowfullscreen`, `referrerpolicy="strict-origin-when-cross-origin"`, and a height clamped to 250 to 1200 pixels (500 if blank). Width is `100%` when "Full width of the page" is checked, otherwise `800`.
- The preview iframe has `allow="geolocation; fullscreen"` but no `referrerpolicy`; its height follows the clamped value.
- Starting views are predefined as whole city, downtown (43.5446, -80.2489, zoom 16), or University of Guelph (43.5320, -80.2262, zoom 16).
- The generated snippet includes a plain link back to the map base after the iframe, crediting OpenStreetMap data.
- Header: a `guelph.bike` home link and a `Site` navigation with Map (`/`), Embed (`/embed.html`, `aria-current="page"`), and About (`/about/`).
- Footer: Privacy (`/about/#privacy`), Source code (GitHub repository), `mailto:hello@guelph.bike`, icon-only Mastodon and Bluesky links named by `aria-label`, and an OpenStreetMap copyright credit. Icons are `aria-hidden` and not focusable.

## Gotchas and non-obvious behaviour

- The generator omits default options from the URL; an empty query therefore relies on the map application's defaults.
- The map URL base is `new URL('./', location.href)`, the directory containing the embed page. Served as `/embed.html`, it is the site root (`/`), not `/parking/`, so preview and copied code target the root map on whichever host serves the page (production, beta, or local) (inferred).
- The builder's preview isn't counted in GoatCounter: `js/map.js` skips counting when framed and the referrer hostname equals its own. The generated `strict-origin-when-cross-origin` policy keeps the embedding site's origin in the referrer, which the map records as that site's hostname (inferred).
- `/about/` and `/about/#privacy` are linked from the header and footer, but no `about/` page exists in the repository yet, so those links 404 for now (inferred).
- Header, footer, and stylesheet paths are root-absolute (`/`, `/css/site.css`), while `favicon.svg` and `js/embed.js` are relative; the page only renders fully when served from the site root (inferred).
- The content-page spec currently lists only `/embed.html`; its comment says to add `/embed/`, `/embed/parking/`, and `/about/` as they arrive.
- Clipboard failure (or no Clipboard API and a failed `execCommand`) selects the generated HTML and asks the user to press Ctrl+C.
