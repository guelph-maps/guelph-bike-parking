const { test, expect } = require('@playwright/test');

const markers = '.leaflet-marker-pane .bp-marker, .leaflet-marker-pane .bp-cluster';
const mapPosition = '#16/43.54480/-80.24820';

test('limits the parking map boundary to overview zooms without resetting its checkbox', async ({ page }) => {
  await page.goto('/parking/?basemap=street&legend=closed#14/43.54480/-80.24820');
  const outline = page.locator('.leaflet-cityBoundary-pane path');
  const layers = page.getByRole('button', { name: 'Layers', exact: true });
  const boundary = page.getByRole('checkbox', { name: 'City boundary' });
  const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true });
  const zoomOut = page.getByRole('button', { name: 'Zoom out', exact: true });
  await expect(outline).toBeVisible();
  await zoomIn.press('Enter');
  await expect(outline).toHaveCount(0);
  await layers.press('Enter');
  await expect(boundary).toBeDisabled();
  await expect(boundary).toBeChecked();

  await zoomOut.press('Enter');
  await expect(outline).toBeVisible();
  await boundary.press('Space');
  await expect(boundary).not.toBeChecked();
  await expect(outline).toHaveCount(0);
  await zoomIn.press('Enter');
  await expect(boundary).toBeDisabled();
  await zoomOut.press('Enter');
  await expect(boundary).toBeEnabled();
  await expect(boundary).not.toBeChecked();
  await expect(outline).toHaveCount(0);
  await boundary.press('Space');
  await expect(outline).toBeVisible();
});

test('the sitemap lists only the canonical public pages', async ({ page, request }) => {
  const response = await request.get('/sitemap.xml');
  expect(response.ok()).toBe(true);
  const urls = await page.evaluate(xml => {
    const sitemap = new DOMParser().parseFromString(xml, 'application/xml');
    return Array.from(sitemap.querySelectorAll('urlset > url > loc'), loc => loc.textContent);
  }, await response.text());
  expect(urls.sort()).toEqual(['/about/', '/embed/', '/embed/parking/', '/map/', '/parking/']
    .map(path => `https://guelph.bike${path}`));
});

test('preserves the original installed app identity from both map addresses', async ({ page }) => {
  for (const path of ['/', '/parking/']) {
    await page.goto(path);
    const manifestUrl = new URL(await page.locator('link[rel="manifest"]').getAttribute('href'), page.url());
    const response = await page.request.get(manifestUrl.href);
    expect(response.ok()).toBe(true);
    const manifest = await response.json();
    expect(typeof manifest.id).toBe('string');
    expect(manifest.id).not.toBe('');
    const originalIdentity = new URL('./', manifestUrl).href;
    const startUrl = new URL(manifest.start_url, manifestUrl);
    expect(startUrl.href).toBe(originalIdentity);
    expect(new URL(manifest.id, startUrl.origin).href).toBe(originalIdentity);
  }
});

test('loads the full map at /parking/ with URL filters and a shared view', async ({ page }) => {
  const url = '/parking/?legend=open&covered=1&types=stands&search=0&routes=1' + mapPosition;
  const routes = [];
  page.on('response', response => {
    if (new URL(response.url()).pathname === '/data/cycle-routes.geojson') routes.push(response.status());
  });
  const response = await page.goto(url);
  expect(response.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Guelph Bike Parking' })).toBeVisible();
  await expect(page.locator(markers).first()).toBeVisible();
  await expect.poll(() => routes).toContain(200);
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Covered or indoor only' })).toBeChecked();
  await expect(page.locator('.bp-types [data-type="stands"] input')).toBeChecked();
  await expect(page.locator('.bp-types [data-type="rack"] input')).not.toBeChecked();
  await expect(page.getByRole('link', { name: 'Embed this map' })).toHaveAttribute('href', '/embed/parking/');

  await page.locator('.leaflet-control-zoom-in').click();
  await expect(page).toHaveURL(/\/parking\/\?[^#]+#17\//);
  const [, lat, lng] = new URL(page.url()).hash.split('/').map(Number);
  expect(lat).toBeCloseTo(43.5448, 3);
  expect(lng).toBeCloseTo(-80.2482, 3);
});

for (const path of ['/', '/parking/']) {
  test(`${path} serves the parking map and points search and previews to /parking/`, async ({ page }) => {
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(response.ok()).toBe(true);
    await expect(page.locator(markers).first()).toBeVisible();
    await expect(page).toHaveURL(current => current.pathname === path);
    const url = 'https://guelph.bike/parking/';
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', url);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', url);
    const { '@graph': entities } = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    expect(entities).toEqual(expect.arrayContaining([
      expect.objectContaining({ '@type': 'WebApplication', '@id': `${url}#app`, url }),
      expect.objectContaining({ '@type': 'Dataset', '@id': `${url}#data`, url })
    ]));
  });

  test(`uses the compact layout in an iframe at ${path} and links to its own full map`, async ({ page }) => {
    const src = `${path}?search=0${mapPosition}`;
    await page.route('**/parking-embed-test', route => route.fulfill({
      contentType: 'text/html',
      body: `<iframe src="${src}" title="Parking map" width="600" height="400"></iframe>`
    }));
    await page.goto('/parking-embed-test');

    const frame = page.frameLocator('iframe');
    await expect(frame.locator('html')).toHaveClass(/bp-embed/);
    await expect(frame.locator(markers).first()).toBeVisible();
    await expect(frame.getByRole('heading', { name: 'Guelph Bike Parking' })).toHaveCount(0);
    await expect(frame.locator('.bp-legend-toggle')).toHaveAttribute('aria-expanded', 'false');
    const fullMap = frame.getByRole('link', { name: 'Guelph bike parking', exact: true });
    await expect(fullMap).toHaveAttribute('href', src);
    await expect(fullMap).toHaveAttribute('target', '_blank');
  });
}

test.describe('MapLibre loading', () => {
  test.use({ serviceWorkers: 'block' });
  const layerNames = page => page.locator('.leaflet-control-layers-base label').allTextContents();

  test('shows parking before MapLibre loads and adds the bike map first in the list once it does', async ({ page }) => {
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route('**/vendor/maplibre-gl/maplibre-gl.js', async route => { await held; await route.continue(); });
    await page.goto('/parking/?legend=closed' + mapPosition, { waitUntil: 'domcontentloaded' });

    await expect(page.locator(markers).first()).toBeVisible();
    expect(await page.evaluate(() => typeof window.maplibregl)).toBe('undefined');
    release();
    await expect.poll(() => layerNames(page)).toEqual([' Bike map', ' Street map']);
  });

  test('falls back to the street map when MapLibre cannot load', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/vendor/maplibre-gl/maplibre-gl.js', route => route.abort());
    await page.goto('/parking/?legend=closed' + mapPosition);

    await expect(page.locator(markers).first()).toBeVisible();
    await expect(page.locator('.leaflet-tile-pane img[src*="tile.openstreetmap.org"]').first()).toBeAttached();
    expect(await layerNames(page)).toEqual([' Street map']);
    await page.getByRole('button', { name: 'About this map', exact: true }).click();
    await expect(page.locator('.bp-offline-box')).toContainText('you’re seeing the street map');
    expect(errors).toEqual([]);
  });

  test('falls back to a working street map when WebGL cannot initialise', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...options) {
        return /webgl/.test(type) ? null : getContext.call(this, type, ...options);
      };
    });
    await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ status: 204 }));
    await page.goto('/parking/?legend=closed#14/43.54480/-80.24820');

    await expect(page.locator(markers).first()).toBeVisible();
    await expect(page.locator('.leaflet-tile-pane img[src*="/14/"]').first()).toBeAttached();
    expect(await layerNames(page)).toEqual([' Street map']);
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    await expect(page.locator('.leaflet-tile-pane img[src*="/15/"]').first()).toBeAttached();
    await expect(page.locator('.leaflet-gl-layer')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('does not load MapLibre twice from an index.html saved before it loaded on its own', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/parking/?*', async route => {
      if (!route.request().isNavigationRequest()) return route.continue();
      const response = await route.fetch();
      const html = (await response.text()).replace(
        '  <script defer src="/vendor/pmtiles/pmtiles.js"></script>\n',
        '  <script defer src="/vendor/maplibre-gl/maplibre-gl.js"></script>\n' +
        '  <script defer src="/vendor/maplibre-gl-leaflet/leaflet-maplibre-gl.js"></script>\n' +
        '  <script defer src="/vendor/pmtiles/pmtiles.js"></script>\n' +
        '  <script defer src="/js/basemap.js?root-paths=1"></script>\n'
      );
      expect(html).toContain('/js/basemap.js?root-paths=1');
      await route.fulfill({ response, body: html });
    });
    await page.goto('/parking/?legend=closed' + mapPosition);

    await expect.poll(() => layerNames(page)).toEqual([' Bike map', ' Street map']);
    expect(await page.locator('script[src*="maplibre-gl.js"], script[src*="basemap.js"]').count()).toBe(3);
    expect(errors).toEqual([]);
  });
});

test('loads /parking/ on the first visit with scripts and styles cached by the previous release', async ({ page, baseURL }) => {
  await page.goto('/tests/fixtures/basemap-cache.html');
  await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); });
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
    .toBe(`${baseURL}/sw.js`);

  // Use the real cache-first fetch handler with the previous asset URLs cached.
  await page.evaluate(async () => {
    const name = (await caches.keys()).find(key => key.startsWith('app-'));
    if (!name) throw new Error('Expected the active worker to have an app cache');
    await caches.delete(name);
    const cache = await caches.open(name);
    await Promise.all(['basemap', 'style', 'map'].map(script => cache.put(`/js/${script}.js`, new Response(
      `throw new Error('Loaded stale ${script}.js');`,
      { headers: { 'Content-Type': 'text/javascript' } }
    ))));
    await cache.put('/css/map.css', new Response('#bp-title { display: none !important; }', {
      headers: { 'Content-Type': 'text/css' }
    }));
  });

  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto('/parking/?legend=closed' + mapPosition);
  expect(response.ok()).toBe(true);
  expect(errors).toEqual([]);
  await expect(page.getByRole('heading', { name: 'Guelph Bike Parking' })).toBeVisible();
  await expect(page.locator(markers).first()).toBeVisible();
});

test('prepares both addresses for offline use on the first visit to /parking/', async ({ page, context, baseURL }) => {
  const options = '?legend=closed&basemap=street' + mapPosition;
  await page.goto('/parking/' + options);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
    .toBe(`${baseURL}/sw.js`);
  const cachedMaplibre = await page.evaluate(async () => {
    const name = (await caches.keys()).find(key => key.startsWith('app-'));
    if (!name) throw new Error('Expected the active worker to have an app cache');
    const cache = await caches.open(name);
    const script = await cache.match('/vendor/maplibre-gl/maplibre-gl.js');
    return (await script.text()).includes('/blob/v5.24.2/LICENSE.txt');
  });
  expect(cachedMaplibre).toBe(true);

  await context.setOffline(true);
  for (const path of ['/', '/parking/']) {
    const response = await page.goto(path + options);
    expect(response.ok()).toBe(true);
    await expect(page.getByRole('heading', { name: 'Guelph Bike Parking' })).toBeVisible();
    await expect(page.locator(markers).first()).toBeVisible();
    await expect(page.getByText('Offline: showing the saved map', { exact: true })).toBeVisible();
  }
});
