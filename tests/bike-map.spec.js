const { test, expect } = require('@playwright/test');

const localView = 'lat=43.545&lng=-80.247&zoom=18';
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==', 'base64');

async function stubStreet(page) {
  await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({
    contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: pixel
  }));
}

test.describe('bike map controls and overlays', () => {
  test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });

  test.beforeEach(async ({ page }) => {
    await stubStreet(page);
    // Capture the actual Leaflet instance without adding production globals.
    await page.route('**/vendor/leaflet/leaflet.js', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()) + '\nL.Map.addInitHook(function () { window.testMap = this; });' });
    });
    const collection = features => ({ type: 'FeatureCollection', features });
    const point = (lng, properties) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, 43.545] }, properties });
    const line = (geometry, properties) => ({ type: 'Feature', geometry, properties });
    const segment = [[-80.252, 43.545], [-80.242, 43.545]];
    const path = { type: 'LineString', coordinates: segment };
    const datasets = {
      'bike-amenities': collection([
        point(-80.245, { amenity: 'drinking_water', name: 'City fountain', fee: 'no', osm: 'node/123' }),
        point(-80.246, { amenity: 'bicycle_repair_station' }),
        point(-80.249, { amenity: 'toilets' })
      ]),
      'bike-parking': collection([
        point(-80.247, { type: 'wave', capacity: 20, covered: 'yes', name: 'Library' }),
        point(-80.24692, { type: 'stands', capacity: 1, name: 'Market' }),
        point(-80.250, { access: 'private', name: 'Private rack' })
      ]),
      'bike-infrastructure': collection([
        line(path, { category: 'bike-path', side: 'left' }),
        line(path, { category: 'painted-lane', side: 'right' }),
        ...['paved', 'unpaved', 'unknown'].map(surface => line(path, { category: 'trail', surface })),
        line(path, { category: 'connection' })
      ]),
      'bike-signed-routes': collection([line({ type: 'MultiLineString', coordinates: [segment] }, {})])
    };
    await page.route('**/data/bike-*.geojson', route => {
      const name = new URL(route.request().url()).pathname.split('/').at(-1).replace('.geojson', '');
      return route.fulfill({ json: datasets[name] });
    });
  });

  test('fits the same Guelph view as the parking map when no view is given', async ({ page }) => {
    await page.goto('/map/?legend=closed&search=0');
    expect(await page.evaluate(() => window.testMap.getCenter().lat)).toBeCloseTo(43.545, 3);
    expect(await page.evaluate(() => window.testMap.getCenter().lng)).toBeCloseTo(-80.2425, 3);
  });

  test('renders sided lines and independent, initially selected amenities', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`/map/?${localView}&water=0&types=bollard&covered=1&cluster=0&basemap=street`);
    const water = page.getByRole('checkbox', { name: 'Drinking water' });
    await expect(water).not.toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'Washrooms' })).toBeChecked();
    await expect(page.getByRole('button', { name: 'Bike repair station' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bike parking: Private rack' })).toHaveCount(0);
    const cluster = page.getByRole('button', { name: 'Zoom to 2 bike parking locations' });
    await expect(cluster).toBeVisible();
    await page.evaluate(() => window.testMap.setZoom(19));
    await expect(cluster).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Bike parking: Market' })).toBeVisible();
    await page.evaluate(() => window.testMap.setZoom(18));
    await expect(cluster).toBeVisible();
    await cluster.press('Enter');
    await expect(page.getByRole('button', { name: 'Bike parking: Library' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bike parking: Market' })).toBeVisible();
    const artwork = await page.locator('.bike-pin-parking svg').evaluateAll(items => items.map(item => item.innerHTML));
    expect(artwork).toHaveLength(2);
    expect(new Set(artwork).size).toBe(1);
    await water.check();
    await expect(page.getByRole('button', { name: 'Drinking water: City fountain' })).toBeVisible();
    await page.getByRole('checkbox', { name: 'Bike repair stations' }).uncheck();
    await expect(page.getByRole('button', { name: 'Bike repair station' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Washroom' })).toBeVisible();
    await expect(page).toHaveURL(/water=0/);
    const strokes = await page.evaluate(() => {
      const paths = [];
      window.testMap.eachLayer(layer => {
        if (!(layer instanceof L.Polyline)) return;
        paths.push([layer.options.color, layer.options.dashArray || '', layer.getLatLngs()[0].lat]);
      });
      return paths;
    });
    expect(strokes.find(([colour]) => colour === '#174e76')[2]).toBeGreaterThan(43.545);
    expect(strokes.find(([colour]) => colour === '#4f2474')[2]).toBeLessThan(43.545);
    expect(strokes.map(([, dash]) => dash)).toEqual(expect.arrayContaining(['8 5 1 5', '1 5', '14 7', '4 24']));
    expect(errors).toEqual([]);
  });

  test('applies precedence, validates the fragment, and keeps iframe options', async ({ page }) => {
    await page.goto(`/map/?lat=43.54&lng=-80.25&zoom=99&legend=0&search=0#12/43.55/-80.26`);
    await expect(page.getByText('Map key', { exact: true })).toBeHidden();
    await expect(page.getByRole('search')).toHaveCount(0);
    expect(await page.evaluate(() => window.testMap.getZoom())).toBe(19);
    expect(await page.evaluate(() => window.testMap.getCenter().lat)).toBeCloseTo(43.54, 4);
    await page.goto('/map/?lat=43.54oops&lng=-80.25&zoom=18#13/43.55/-80.26');
    expect(await page.evaluate(() => window.testMap.getZoom())).toBe(13);
    await page.evaluate(() => {
      const iframe = document.createElement('iframe');
      iframe.src = '/map/?legend=closed&water=0&embed=1&builder-preview=1#13/43.55/-80.26';
      document.body.append(iframe);
    });
    const frame = page.frameLocator('iframe');
    const full = frame.getByRole('link', { name: /Open full bike map/ });
    await expect(full).toHaveAttribute('href', /\/map\/\?legend=closed&water=0#13\/43.55\/-80.26$/);
    await expect(frame.getByRole('checkbox', { name: 'Drinking water' })).toBeHidden();
    const frameMap = frame.getByRole('region', { name: 'Guelph cycling map' });
    expect(await frameMap.evaluate(() => window.testMap.scrollWheelZoom.enabled())).toBe(false);
    await frameMap.focus();
    expect(await frameMap.evaluate(() => window.testMap.scrollWheelZoom.enabled())).toBe(true);
  });

  test('keeps controls usable on a narrow, short screen and restores popup focus', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 360 });
    await page.goto(`/map/?${localView}&search=0`);
    await expect(page.getByRole('checkbox', { name: 'Drinking water' })).toBeHidden();
    await page.keyboard.press('Tab');
    const summary = page.getByText('Map key', { exact: true });
    await expect(summary).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('region', { name: 'Map symbols and layers' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('checkbox', { name: 'Bike repair stations' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(summary).toBeFocused();
    await expect(page.getByRole('checkbox', { name: 'Bike repair stations' })).toBeHidden();
    await summary.press('Enter');
    const zoom = page.getByRole('button', { name: 'Zoom in', exact: true });
    await zoom.click();
    await expect(page.getByRole('link', { name: 'OpenStreetMap' })).toBeInViewport();
    await summary.press('Enter');
    const marker = page.getByRole('button', { name: 'Drinking water: City fountain' });
    await marker.press('Space');
    await expect(page.locator('.leaflet-popup strong')).toBeFocused();
    await expect(page.getByRole('dialog', { name: 'Drinking water: City fountain' })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Details on OpenStreetMap' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(marker).toBeFocused();
    await expect(page.locator('.leaflet-popup')).toHaveCount(0);
    const park = page.getByRole('button', { name: 'Bike parking: Library' });
    await page.evaluate(() => window.testMap.setView([43.545, -80.247], 18, { animate: false }));
    await page.getByRole('button', { name: 'Zoom to 2 bike parking locations' }).press('Space');
    await expect(page.locator('.bike-pin-parking:focus')).toHaveCount(1);
    await park.press('Enter');
    await expect(page.locator('.leaflet-popup strong')).toHaveText('Bike parking: Library');
    await expect(page.getByRole('dialog', { name: 'Bike parking: Library' })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: /Close Bike parking/ })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('.leaflet-popup :focus')).toHaveCount(0);
    await page.getByRole('button', { name: /Close Bike parking/ }).press('Space');
    await expect(park).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });

  test('keeps zoom and attribution visible and operable with the key open on phone layouts', async ({ page }) => {
    for (const viewport of [{ width: 320, height: 360 }, { width: 568, height: 320 }]) {
      await page.setViewportSize(viewport);
      await page.goto('/map/?legend=open&search=0');
      const zoom = page.getByRole('button', { name: 'Zoom in', exact: true });
      const attribution = page.getByRole('link', { name: 'OpenStreetMap' });
      await expect(page.getByText('Map key', { exact: true })).toBeVisible();
      await expect(zoom).toBeInViewport();
      await expect(attribution).toBeInViewport();
      const targetsAreTopmost = await page.evaluate(() => ['.leaflet-control-zoom-in', '.leaflet-control-attribution a']
        .every(selector => {
          const element = document.querySelector(selector);
          const rect = element.getBoundingClientRect();
          return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        }));
      expect(targetsAreTopmost).toBe(true);
      const before = await page.evaluate(() => window.testMap.getZoom());
      await zoom.click();
      await expect.poll(() => page.evaluate(() => window.testMap.getZoom())).toBeGreaterThan(before);
    }
  });

  test('reports partial data and retains parking and search', async ({ page }) => {
    await page.route('**/data/bike-amenities.geojson', route => route.fulfill({ status: 404 }));
    await page.route('https://photon.komoot.io/**', route => route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { features: [{ geometry: { coordinates: [-80.25, 43.55] }, properties: { name: 'Library', city: 'Guelph' } }] }
    }));
    await page.goto(`/map/?${localView}`);
    await expect(page.locator('#map-status')).toContainText('Bike repair stations, drinking water, and washrooms unavailable.');
    await expect(page.getByRole('button', { name: /Zoom to 2 bike parking/ })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Address or place in Guelph' }).fill('Library');
    await page.getByRole('button', { name: 'Search', exact: true }).press('Enter');
    await page.getByRole('button', { name: 'Library, Guelph' }).press('Enter');
    expect(await page.evaluate(() => window.testMap.getCenter().lat)).toBeCloseTo(43.55, 5);
    await expect(page.getByRole('region', { name: 'Guelph cycling map' })).toBeFocused();
  });

  test('falls back when WebGL cannot initialise without losing overlays', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...options) {
        return /webgl/.test(type) ? null : getContext.call(this, type, ...options);
      };
    });
    await page.goto(`/map/?${localView}`);
    await expect(page.locator('#map-status')).toContainText('Showing the street map');
    await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible();
    await expect(page.locator('.leaflet-overlay-pane path').first()).toBeAttached();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    expect(await page.evaluate(() => window.testMap.getZoom())).toBeGreaterThan(18);
    expect(errors).toEqual([]);
  });
});

test('reopens offline and can enable an amenity hidden on the previous visit', async ({ context, page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chromium verifies service-worker navigation in an offline context');
  await stubStreet(page);
  await page.goto('/map/?water=0');
  await expect(page.getByRole('checkbox', { name: 'Drinking water' })).not.toBeChecked();
  await expect.poll(() => page.evaluate(async () => {
    const cache = await caches.open('data-v1');
    return !!navigator.serviceWorker.controller &&
      (await Promise.all(['bike-parking', 'bike-infrastructure', 'bike-signed-routes', 'bike-amenities']
        .map(name => cache.match(`/data/${name}.geojson`)))).every(Boolean);
  })).toBe(true);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.locator('#map-status')).toContainText('Basemap unavailable offline');
    await page.getByRole('checkbox', { name: 'Drinking water' }).check();
    await expect(page.locator('.bike-pin-drinking_water').first()).toBeAttached();
    await expect(page.locator('.leaflet-overlay-pane path').first()).toBeAttached();
    await expect(page.locator('#map-status')).not.toContainText('Cycling infrastructure unavailable');
  } finally {
    await context.setOffline(false);
  }
});

test('publishes a crawlable and canonical map without JavaScript', async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.goto('/map/?legend=0');
    await expect(page).toHaveTitle('Guelph Bike Map');
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://guelph.bike/map/');
    await expect(page.getByRole('heading', { name: 'Guelph Bike Map', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'cycling infrastructure data' })).toBeVisible();
    expect(await (await page.request.get('/sitemap.xml')).text()).toContain('<loc>https://guelph.bike/map/</loc>');
  } finally {
    await page.close();
  }
});
