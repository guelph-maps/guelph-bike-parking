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
        point(-80.236, { type: 'stands', name: 'Neighbourhood rack' }),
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

  test('shows the dashed city boundary below cycling routes only at overview zooms', async ({ page }) => {
    await page.goto('/map/?lat=43.545&lng=-80.247&zoom=13&legend=open&search=0');
    const boundary = page.locator('.leaflet-cityBoundary-pane path');
    const keySample = page.getByText('City boundary', { exact: true });
    await expect(boundary).toBeVisible();
    await expect(boundary).toHaveAttribute('stroke', '#0f766e');
    await expect(boundary).toHaveAttribute('stroke-dasharray', '8 6');
    await expect(boundary).toHaveAttribute('fill', 'none');
    await expect(keySample).toBeVisible();
    const paneOrder = await boundary.evaluate(path => {
      const z = pane => Number(getComputedStyle(pane).zIndex);
      return z(path.closest('.leaflet-pane')) < z(document.querySelector('.leaflet-overlay-pane')) &&
        z(path.closest('.leaflet-pane')) < z(document.querySelector('.leaflet-signedRoutes-pane'));
    });
    expect(paneOrder).toBe(true);

    await page.evaluate(() => window.testMap.setZoom(14.5));
    await expect(boundary).toHaveCount(0);
    await expect(keySample).toBeHidden();
    await expect(page.locator('.leaflet-signedRoutes-pane path').first()).toBeAttached();

    await page.evaluate(() => window.testMap.setZoom(14));
    await expect(boundary).toBeAttached();
    await expect(keySample).toBeVisible();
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
    await expect(cluster.locator('.bike-cluster-count')).toHaveText('2');
    await expect(cluster.locator('.bike-point-glyph')).toHaveCSS('width', '18px');
    expect(await cluster.locator('svg').innerHTML()).toBe(await page.locator('#key-items .bike-point-glyph').first().innerHTML());
    const clusterColours = await cluster.evaluate(el => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
    await expect(page.locator('#key-places .bike-key-cluster .bike-cluster-count')).toBeVisible();
    await expect(page.locator('#key-places .bike-point-glyph').first()).toHaveAttribute('width', '14');
    await page.evaluate(() => window.testMap.setZoom(19));
    await expect(cluster).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Bike parking: Market' })).toBeVisible();
    expect(await page.getByRole('button', { name: 'Bike parking: Market' }).evaluate(el =>
      [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]
    )).toEqual(clusterColours);
    await expect(page.locator('.bike-pin-parking .bike-point-glyph').first()).toHaveAttribute('width', '14');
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
    expect(strokes.find(([colour]) => colour === '#984ea3')[2]).toBeGreaterThan(43.545);
    expect(strokes.find(([colour]) => colour === '#377eb8')[2]).toBeLessThan(43.545);
    const trailDashes = strokes.filter(([colour]) => colour === '#347a37').map(([, dash]) => dash);
    expect(trailDashes.sort()).toEqual(['', '1 5', '1 5']);
    expect(strokes.map(([, dash]) => dash)).toEqual(expect.arrayContaining(['6 6', '0 18']));
    expect(errors).toEqual([]);
  });

  test('joins connected signed-route ways so dots stay evenly spaced through junctions', async ({ page }) => {
    const way = coordinates => ({ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: [coordinates] }, properties: {} });
    await page.route('**/data/bike-signed-routes.geojson', route => route.fulfill({ json: {
      type: 'FeatureCollection',
      features: [
        way([[-80.246, 43.545], [-80.244, 43.545]]),
        way([[-80.250, 43.545], [-80.248, 43.545]]),
        way([[-80.246, 43.545], [-80.248, 43.545]])
      ]
    } }));
    await page.goto(`/map/?${localView}&legend=closed&search=0`);
    await expect(page.locator('.bike-route')).toHaveCount(1);
    const lngs = await page.evaluate(() => {
      let coords;
      window.testMap.eachLayer(layer => {
        if (layer instanceof L.Polyline && layer.options.className === 'bike-route') coords = layer.getLatLngs().map(point => point.lng);
      });
      return coords;
    });
    expect(lngs).toEqual([-80.25, -80.248, -80.246, -80.244]);
  });

  test('stops side lines short of a crossing street and draws higher-priority lines on top', async ({ page }) => {
    const feature = (coordinates, properties) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates }, properties });
    const crossing = [[-80.250, 43.545], [-80.246, 43.545], [-80.244, 43.545], [-80.242, 43.545]];
    const ending = [[-80.246, 43.544], [-80.246, 43.545]];
    const oblique = [[-80.2444, 43.5447], [-80.244, 43.545]];
    const bend = [[-80.250, 43.546], [-80.250, 43.545]];
    await page.route('**/data/bike-infrastructure.geojson', route => route.fulfill({ json: {
      type: 'FeatureCollection',
      features: [
        feature(ending, { osm: 'way/2', category: 'bike-path', side: 'left' }),
        feature(oblique, { osm: 'way/6', category: 'bike-path', side: 'left' }),
        feature(crossing, { osm: 'way/1', category: 'painted-lane', side: 'left' }),
        feature(crossing, { osm: 'way/1', category: 'painted-lane', side: 'right' }),
        feature(bend, { osm: 'way/3', category: 'painted-lane', side: 'right' }),
        feature([[-80.249, 43.544], [-80.249, 43.546]], { osm: 'way/4', category: 'trail', surface: 'paved' }),
        feature([[-80.247, 43.544], [-80.247, 43.546]], { osm: 'way/5', category: 'connection' })
      ]
    } }));
    await page.goto(`/map/?${localView}&legend=closed&search=0`);
    await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(8);
    const result = await page.evaluate(() => {
      const map = window.testMap;
      const lines = [];
      map.eachLayer(layer => { if (layer instanceof L.Polyline && !(layer instanceof L.Polygon)) lines.push(layer); });
      const ends = colour => lines.filter(layer => layer.options.color === colour && !layer.options.className)
        .map(layer => layer.getLatLngs()).map(latlngs => [latlngs[0], latlngs.at(-1)].map(point => map.latLngToContainerPoint(point)));
      const junction = map.latLngToContainerPoint([43.545, -80.246]);
      const bendCorner = map.latLngToContainerPoint([43.545, -80.250]);
      const order = [...document.querySelectorAll('.leaflet-overlay-pane path')].map(path => path.getAttribute('stroke'));
      const z = pane => Number(getComputedStyle(map.getPane(pane)).zIndex);
      return {
        pathGaps: lines.filter(layer => layer.options.color === '#984ea3' && !layer.options.className)
          .map(layer => map.project(layer.getLatLngs().at(-1)).y - map.project([43.545, -80.246]).y),
        laneEnds: ends('#377eb8').map(([start, end]) => [start.distanceTo(bendCorner), end.distanceTo(bendCorner)]),
        order: [order.indexOf('#347a37'), order.indexOf('#377eb8'), order.lastIndexOf('#984ea3')],
        casingsFirst: order.lastIndexOf('#fff') < order.indexOf('#984ea3'),
        connectionBelowRoutes: z('connections') < z('signedRoutes') && z('connections') < z('overlayPane')
      };
    });
    // Square-on or oblique, the path's 2px cap meets the near lane (5px out,
    // 1.25px half width) with half a pixel of overlap and no casing gap.
    for (const gap of result.pathGaps) expect(gap).toBeCloseTo(7.75, 0);
    // The lane that only turns a corner onto another way keeps its end at the bend.
    expect(Math.min(...result.laneEnds.flat())).toBeLessThan(6);
    expect(result.order[0]).toBeLessThan(result.order[1]);
    expect(result.order[1]).toBeLessThan(result.order[2]);
    expect(result.connectionBelowRoutes).toBe(true);
    // No path's white casing is painted over another path's stroke, so joins show no seam.
    expect(result.casingsFirst).toBe(true);
  });

  test('shows small bubble-free symbols and subdued routes at city zoom, and full markers close up', async ({ page }) => {
    await page.goto('/map/?lat=43.545&lng=-80.247&zoom=13&legend=open');
    const cluster = page.getByRole('button', { name: 'Zoom to 3 bike parking locations' });
    await expect(cluster).toBeVisible();
    await expect(cluster.locator('.bike-cluster-count')).toBeHidden();
    await expect(cluster).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(cluster.locator('svg')).toHaveCSS('width', '15px');
    const water = page.getByRole('button', { name: 'Drinking water: City fountain' });
    await expect(water).toBeVisible();
    await expect(water).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(water.locator('svg')).toHaveCSS('width', '13px');
    expect((await water.boundingBox()).width).toBeGreaterThanOrEqual(24);
    const clusterWins = await cluster.evaluate(element => {
      const rect = element.getBoundingClientRect();
      const centre = [rect.x + rect.width / 2, rect.y + rect.height / 2];
      const map = window.testMap;
      const mapRect = map.getContainer().getBoundingClientRect();
      const fountain = document.querySelector('.bike-pin-drinking_water');
      map.eachLayer(layer => {
        if (layer.getElement?.() === fountain) {
          layer.setLatLng(map.containerPointToLatLng([centre[0] - mapRect.x, centre[1] - mapRect.y]));
        }
      });
      return element.contains(document.elementFromPoint(...centre));
    });
    expect(clusterWins).toBe(true);
    const route = page.locator('.bike-route').first();
    const routePane = page.locator('.leaflet-signedRoutes-pane');
    await expect(route).toHaveCSS('stroke-width', '3px');
    await expect(page.locator('.bike-route-casing').first()).toBeHidden();
    expect(Number(await routePane.evaluate(element => getComputedStyle(element).zIndex)))
      .toBeLessThan(Number(await page.locator('.leaflet-overlay-pane').evaluate(element => getComputedStyle(element).zIndex)));
    await page.evaluate(() => window.testMap.setZoom(15));
    await expect(route).toHaveCSS('stroke-width', '5px');
    await expect(routePane).toHaveCSS('z-index', '410');
    await expect(cluster).toHaveCount(0);
    const rack = page.getByRole('button', { name: 'Bike parking: Neighbourhood rack' });
    await expect(rack).toBeVisible();
    await expect(rack).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(water).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(water.locator('svg')).toHaveCSS('width', '14px');
  });

  test('draws street names in a separate layer above signed routes and infrastructure', async ({ page }) => {
    await page.route('**/vendor/maplibre-gl-leaflet/leaflet-maplibre-gl.js', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()) +
        '\nconst makeGl = L.maplibreGL; window.testGl = {};' +
        '\nL.maplibreGL = options => { window.testGl[options.pane] = [...new Set(options.style.layers.map(layer => layer.type))]; return makeGl(options); };' });
    });
    await page.goto(`/map/?${localView}&legend=closed&search=0`);
    await expect(page.locator('.bike-route').first()).toBeAttached();
    const labels = page.locator('.leaflet-bikeLabels-pane');
    await expect(labels).toHaveAttribute('aria-hidden', 'true');
    await expect(labels).toHaveCSS('pointer-events', 'none');
    await expect.poll(() => page.evaluate(() => window.testGl?.bikeLabels)).toEqual(['symbol']);
    const layerTypes = await page.evaluate(() => window.testGl);
    expect(layerTypes.bikeBasemap).toContain('line');
    expect(layerTypes.bikeBasemap).not.toContain('symbol');
    // Without a tile archive the map falls back to raster tiles, which carry their own names.
    await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible();
    await expect(labels.locator('canvas')).toHaveCount(0);
    for (const zoom of [17, 14]) {
      await page.evaluate(zoom => window.testMap.setZoom(zoom), zoom);
      const [label, ...below] = await page.evaluate(() => ['bikeLabels', 'signedRoutes', 'overlayPane', 'connections']
        .map(pane => Number(getComputedStyle(window.testMap.getPane(pane)).zIndex)));
      for (const z of below) expect(label).toBeGreaterThan(z);
    }
  });

  test('toggles parking clusters and individual markers independently of other layers', async ({ page }) => {
    const path = `/map/?${localView}&legend=open`;
    await page.goto(path);
    const parking = page.getByRole('checkbox', { name: 'Bike parking', exact: true });
    const cluster = page.getByRole('button', { name: 'Zoom to 2 bike parking locations' });
    const marker = page.getByRole('button', { name: 'Bike parking: Library' });
    const water = page.getByRole('button', { name: 'Drinking water: City fountain' });
    const infrastructure = page.locator('.leaflet-overlay-pane path').first();
    await expect(parking).toBeChecked();
    await expect(cluster).toBeVisible();
    await expect(water).toBeVisible();
    await expect(infrastructure).toBeAttached();

    await parking.press('Space');
    await expect(parking).not.toBeChecked();
    await expect(cluster).toHaveCount(0);
    await expect(water).toBeVisible();
    await expect(infrastructure).toBeAttached();
    await parking.check();
    await expect(cluster).toBeVisible();

    await page.evaluate(() => window.testMap.setZoom(19));
    await expect(marker).toBeVisible();
    await parking.uncheck();
    await expect(marker).toHaveCount(0);
    await parking.check();
    await expect(marker).toBeVisible();
    await expect(page).toHaveURL(path);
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
    await expect(page.getByRole('link', { name: 'Bike map' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Bike parking' })).toBeFocused();
    await page.keyboard.press('Tab');
    const summary = page.getByText('Map key', { exact: true });
    await expect(summary).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('region', { name: 'Map symbols and layers' })).toBeFocused();
    await page.keyboard.press('Tab');
    const trails = page.getByText('Trail surfaces', { exact: true });
    await expect(trails).toBeFocused();
    await expect(page.getByText('Unpaved', { exact: true })).toBeHidden();
    await trails.press('Enter');
    await expect(page.getByText('Unpaved', { exact: true })).toBeVisible();
    await expect(page.getByText('Unknown surface')).toHaveCount(0);
    await trails.press('Enter');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('checkbox', { name: 'Bike parking', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    const amenities = page.getByText('Amenities', { exact: true });
    await expect(amenities).toBeFocused();
    await expect(page.getByRole('checkbox', { name: 'Bike repair stations' })).toBeHidden();
    await amenities.press('Enter');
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
    await expect(page.getByRole('link', { name: 'Details on the parking map' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: /Close Bike parking/ })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('.leaflet-popup :focus')).toHaveCount(0);
    await page.getByRole('button', { name: /Close Bike parking/ }).press('Space');
    await expect(park).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });

  test('links parking popups to the parking map centred on the rack with no filters', async ({ page }) => {
    await page.goto(`/map/?lat=43.545&lng=-80.236&zoom=18&types=bollard&covered=1&cluster=0&water=0&legend=closed`);
    const marker = page.getByRole('button', { name: 'Bike parking: Neighbourhood rack' });
    await marker.press('Enter');
    const link = page.getByRole('link', { name: 'Details on the parking map' });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', '/parking/#18/43.54500/-80.23600');
    await link.press('Enter');

    await expect(page).toHaveURL(/\/parking\/#18\/43\.54500\/-80\.23600$/);
    expect(new URL(page.url()).search).toBe('');
    await expect(page.getByRole('navigation', { name: 'Maps' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.testMap && window.testMap.getZoom())).toBe(18);
    const centre = await page.evaluate(() => window.testMap.getCenter());
    expect(centre.lat).toBeCloseTo(43.545, 4);
    expect(centre.lng).toBeCloseTo(-80.236, 4);
    // No bike-map filters or options were carried into the URL or the filter state.
    const covered = page.getByRole('checkbox', { name: 'Covered or indoor only' });
    await expect(covered).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Reset filters' })).toBeHidden();

    // A closer zoom on the bike map stays the current zoom instead of backing off to 18.
    await page.goto(`/map/?lat=43.545&lng=-80.236&zoom=19&types=stands&legend=closed`);
    await marker.press('Enter');
    await expect(link).toHaveAttribute('href', '/parking/#19/43.54500/-80.23600');

    // The link follows the map's live zoom after the popup was built, not the zoom at load.
    await page.evaluate(() => window.testMap.setZoom(18.5));
    await page.keyboard.press('Escape');
    await marker.press('Enter');
    await expect(link).toHaveAttribute('href', '/parking/#18.5/43.54500/-80.23600');
  });

  test('keeps search and the map key separate on phones, including search results', async ({ page }) => {
    await page.route('https://photon.komoot.io/**', route => route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { features: Array.from({ length: 5 }, (_, index) => ({
        geometry: { type: 'Point', coordinates: [-80.247, 43.545] },
        properties: { name: `Library ${index + 1}` }
      })) }
    }));
    for (const viewport of [{ width: 390, height: 844 }, { width: 568, height: 320 }, { width: 740, height: 360 }]) {
      await page.setViewportSize(viewport);
      await page.goto('/map/?legend=closed');
      const search = page.getByRole('searchbox');
      const key = page.getByText('Map key', { exact: true });
      await key.click();
      if (viewport.width === 390) {
        await expect(page.getByRole('checkbox', { name: 'Bike parking', exact: true })).toBeInViewport();
        expect((await page.locator('#map-key').boundingBox()).height).toBeLessThan(viewport.height / 2);
      }
      await search.fill('Library');
      await search.press('Enter');
      await expect(page.locator('#search-status')).toHaveText('5 results');
      await expect(key).toBeInViewport();
      await key.click();
      await expect(page.getByRole('checkbox', { name: 'Bike parking', exact: true })).toBeHidden();
      await expect(search).toBeInViewport();
      await search.click();
    }
  });

  test('keeps map controls and attribution visible and operable with the key open on phone layouts', async ({ page }) => {
    for (const viewport of [{ width: 320, height: 360 }, { width: 568, height: 320 }, { width: 740, height: 360 }]) {
      await page.setViewportSize(viewport);
      await page.goto('/map/?legend=open&search=0');
      const zoom = page.getByRole('button', { name: 'Zoom in', exact: true });
      const locate = page.getByRole('button', { name: 'Show my location' });
      const fullscreen = page.getByRole('button', { name: 'Full screen' });
      const attribution = page.getByRole('link', { name: 'OpenStreetMap' });
      await expect(page.getByText('Map key', { exact: true })).toBeVisible();
      await expect(zoom).toBeInViewport();
      await expect(locate).toBeInViewport();
      const fullscreenSupported = await page.evaluate(() =>
        !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen) &&
        !!(document.fullscreenEnabled || document.webkitFullscreenEnabled)
      );
      if (fullscreenSupported) await expect(fullscreen).toBeInViewport();
      await expect(attribution).toBeInViewport();
      const targetsAreTopmost = await page.evaluate(() => {
        const selectors = ['.leaflet-control-zoom-in', '.map-locate', '.leaflet-control-attribution a'];
        if (document.querySelector('.map-fullscreen')) selectors.push('.map-fullscreen');
        return selectors.every(selector => {
          const element = document.querySelector(selector);
          const rect = element.getBoundingClientRect();
          return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        });
      });
      expect(targetsAreTopmost).toBe(true);
      const before = await page.evaluate(() => window.testMap.getZoom());
      await zoom.click();
      await expect.poll(() => page.evaluate(() => window.testMap.getZoom())).toBeGreaterThan(before);
    }
  });

  test('aligns the dark 44px map controls on both pages', async ({ page }) => {
    for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      for (const path of ['/parking/?basemap=street', '/map/']) {
        await page.goto(`${path}${path.includes('?') ? '&' : '?'}${localView}&legend=open&search=0`);
        const zoom = page.getByRole('button', { name: 'Zoom in', exact: true });
        const zoomOut = page.getByRole('button', { name: 'Zoom out', exact: true });
        const locate = page.getByRole('button', { name: 'Show my location' });
        const fullscreen = page.getByRole('button', { name: 'Full screen' });
        const fullscreenSupported = await page.evaluate(() =>
          !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen) &&
          !!(document.fullscreenEnabled || document.webkitFullscreenEnabled)
        );
        await expect(zoom).toBeVisible();
        const x = (await zoom.boundingBox()).x;
        async function expectAligned(control) {
          await expect(control).toBeInViewport();
          const bounds = await control.boundingBox();
          expect(bounds.x).toBeCloseTo(x);
          expect(bounds.width).toBeCloseTo(44);
          expect(bounds.height).toBeCloseTo(44);
        }
        for (const control of [zoom, zoomOut, locate, ...(fullscreenSupported ? [fullscreen] : [])]) {
          await expectAligned(control);
          await expect(control).toHaveCSS('color', 'rgb(15, 23, 42)');
        }
        const layers = page.locator('.leaflet-control-layers-toggle');
        if (path.startsWith('/parking/')) {
          await expectAligned(layers);
          const layersBox = await layers.boundingBox();
          const keyBox = await page.locator('.bp-legend').boundingBox();
          expect(keyBox.y + keyBox.height).toBeLessThanOrEqual(layersBox.y);
        } else {
          await expect(layers).toHaveCount(0);
        }
      }
    }
  });

  test('uses the parking map’s upper-right panel layout and attribution', async ({ page }) => {
    await page.setViewportSize({ width: 740, height: 360 });
    async function layout(path, keySelector) {
      await page.goto(path);
      const key = page.locator(keySelector);
      const credit = page.locator('.leaflet-bottom.leaflet-right .leaflet-control-attribution');
      await expect(credit).toHaveText('© OpenStreetMap contributors');
      const link = credit.getByRole('link', { name: 'OpenStreetMap' });
      await expect(link).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
      await expect(link).toHaveAttribute('target', '_blank');
      const panel = await key.boundingBox();
      const map = await page.locator('#map').boundingBox();
      return {
        rightInset: map.x + map.width - panel.x - panel.width,
        topInset: panel.y - map.y,
        width: panel.width,
        credit: await credit.evaluate(el => {
          const style = getComputedStyle(el);
          return [style.fontSize, style.color, style.backgroundColor, getComputedStyle(el.querySelector('a')).color];
        })
      };
    }
    const parkingLayout = await layout('/parking/?basemap=street&legend=open', '.bp-legend');
    expect(await layout('/map/?legend=open&search=0', '#map-key')).toEqual(parkingLayout);
    const symbols = await page.getByRole('heading', { name: 'Map symbols' }).boundingBox();
    const places = await page.getByRole('heading', { name: 'Parking and amenities' }).boundingBox();
    expect(symbols.y).toBe(places.y);
    expect(places.x).toBeGreaterThan(symbols.x);
    const scrollHint = page.locator('.bike-key-scroll');
    await expect(scrollHint).toBeVisible();
    await page.locator('.bike-key-body').press('End');
    await expect(scrollHint).toBeHidden();
  });

  test('reports partial data and retains parking and search', async ({ page }) => {
    await page.route('**/data/bike-amenities.geojson', route => route.fulfill({ status: 404 }));
    await page.route('**/data/guelph-boundary.geojson', route => route.fulfill({ status: 404 }));
    await page.route('https://photon.komoot.io/**', route => route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { features: [{ geometry: { coordinates: [-80.25, 43.55] }, properties: { name: 'Library', city: 'Guelph' } }] }
    }));
    await page.goto(`/map/?${localView}`);
    await expect(page.locator('#map-status')).toContainText('Bike repair stations, drinking water, and washrooms unavailable.');
    await expect(page.locator('#map-status')).toContainText('City boundary unavailable.');
    await expect(page.getByRole('button', { name: /Zoom to 2 bike parking/ })).toBeVisible();
    await expect(page.getByRole('search', { name: 'Map search' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show my location' })).toBeVisible();
    const fullscreenSupported = await page.evaluate(() =>
      !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen) &&
      !!(document.fullscreenEnabled || document.webkitFullscreenEnabled)
    );
    if (fullscreenSupported) await expect(page.getByRole('button', { name: 'Full screen' })).toBeVisible();
    else await expect(fullscreen).toHaveCount(0);
    const search = page.getByRole('searchbox', { name: 'Search address or place' });
    await search.fill('Library');
    await search.press('Enter');
    await page.getByRole('button', { name: 'Library, Guelph' }).press('Enter');
    expect(await page.evaluate(() => window.testMap.getCenter().lat)).toBeCloseTo(43.55, 5);
    await expect(page.getByRole('region', { name: 'Guelph cycling map' })).toBeFocused();
  });

  test('falls back when WebGL cannot initialise without a banner or loss of overlays', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...options) {
        return /webgl/.test(type) ? null : getContext.call(this, type, ...options);
      };
    });
    await page.goto(`/map/?${localView}`);
    await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible();
    await expect(page.locator('.leaflet-overlay-pane path').first()).toBeAttached();
    await expect(page.locator('#map-status')).toBeEmpty();
    await page.getByRole('button', { name: 'Zoom in', exact: true }).click();
    expect(await page.evaluate(() => window.testMap.getZoom())).toBeGreaterThan(18);
    expect(errors).toEqual([]);
  });
});

test.describe('MapLibre loading on /map/', () => {
  test.use({ serviceWorkers: 'block' });

  test('draws the cycling layers before MapLibre loads', async ({ page }) => {
    await stubStreet(page);
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route('**/vendor/maplibre-gl/maplibre-gl.js', async route => { await held; await route.continue(); });
    await page.goto(`/map/?${localView}`, { waitUntil: 'domcontentloaded' });

    await expect(page.locator('.leaflet-overlay-pane path').first()).toBeAttached();
    expect(await page.evaluate(() => typeof window.maplibregl)).toBe('undefined');
    release();
    await expect.poll(() => page.evaluate(() => typeof window.BikeBasemap)).toBe('object');
  });

  test('falls back to the street map when MapLibre cannot load', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await stubStreet(page);
    await page.route('**/vendor/maplibre-gl/maplibre-gl.js', route => route.abort());
    await page.goto(`/map/?${localView}`);

    await expect(page.locator('.leaflet-tile-pane img[src*="tile.openstreetmap.org"]').first()).toBeAttached();
    await expect(page.locator('.leaflet-overlay-pane path').first()).toBeAttached();
    await expect(page.locator('#map-status')).toBeEmpty();
    expect(errors).toEqual([]);
  });

  test('does not load MapLibre twice from a page saved before it loaded on its own', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await stubStreet(page);
    await page.route('**/map/?*', async route => {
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
    await page.goto(`/map/?${localView}`);

    await expect(page.locator('.leaflet-overlay-pane path').first()).toBeAttached();
    await expect(page.locator('.leaflet-tile-pane img[src*="tile.openstreetmap.org"]').first()).toBeAttached();
    expect(await page.locator('script[src*="maplibre-gl.js"], script[src*="basemap.js"]').count()).toBe(3);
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
    await expect(page.getByRole('button', { name: 'Show my location' })).toHaveCSS('width', '44px');
    await page.getByRole('checkbox', { name: 'Drinking water' }).check();
    await expect(page.locator('.bike-pin-drinking_water').first()).toBeAttached();
    await expect(page.locator('.leaflet-cityBoundary-pane path')).toBeVisible();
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
