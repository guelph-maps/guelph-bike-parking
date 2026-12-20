const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });

async function exposeMap(page) {
  await page.route('**/vendor/leaflet/leaflet.js', async route => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      body: (await response.text()) + '\nL.Map.addInitHook(function () { window.testMap = this; });'
    });
  });
}

function boxesOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
    a.y < b.y + b.height && a.y + a.height > b.y;
}

test('switches from the bike map to parking with its initial view and no map options', async ({ page }) => {
  await exposeMap(page);
  await page.goto('/map/?lat=43.54321&lng=-80.24678&zoom=17&repair=0&water=0&legend=closed&search=0');

  const nav = page.getByRole('navigation', { name: 'Maps' });
  await expect(nav.getByRole('link', { name: 'Bike map' })).toHaveAttribute('aria-current', 'page');
  const parking = nav.getByRole('link', { name: 'Bike parking' });
  const view = await page.evaluate(() => {
    const centre = window.testMap.getCenter();
    return { hash: `#${window.testMap.getZoom()}/${centre.lat.toFixed(5)}/${centre.lng.toFixed(5)}`, lat: centre.lat, lng: centre.lng };
  });
  await expect(parking).toHaveAttribute('href', `/parking/${view.hash}`);
  await parking.focus();
  await parking.press('Enter');

  await expect(page).toHaveURL(new URL(`/parking/${view.hash}`, page.url()).href);
  await expect(page.getByRole('navigation', { name: 'Maps' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.testMap && window.testMap.getZoom())).toBe(17);
  const parkingView = await page.evaluate(() => window.testMap.getCenter());
  expect(Math.abs(parkingView.lat - view.lat)).toBeLessThan(0.000011);
  expect(Math.abs(parkingView.lng - view.lng)).toBeLessThan(0.000011);
  expect(new URL(page.url()).search).toBe('');
  await expect(page.getByRole('link', { name: 'Bike parking' })).toHaveAttribute('aria-current', 'page');
});

test('switches from parking to the bike map with its live initial view and no filters', async ({ page }) => {
  await exposeMap(page);
  await page.goto('/parking/?types=stands&covered=1&basemap=street&routes=1&legend=closed&search=0&lat=43.54481&lng=-80.24821&zoom=16');

  const nav = page.getByRole('navigation', { name: 'Maps' });
  await expect(nav.getByRole('link', { name: 'Bike parking' })).toHaveAttribute('aria-current', 'page');
  const bike = nav.getByRole('link', { name: 'Bike map' });
  const view = await page.evaluate(() => {
    const centre = window.testMap.getCenter();
    return { hash: `#${window.testMap.getZoom()}/${centre.lat.toFixed(5)}/${centre.lng.toFixed(5)}`, lat: centre.lat, lng: centre.lng };
  });
  await expect(bike).toHaveAttribute('href', `/map/${view.hash}`);
  await bike.focus();
  await bike.press('Enter');

  await expect(page).toHaveURL(new URL(`/map/${view.hash}`, page.url()).href);
  await expect(page.getByRole('navigation', { name: 'Maps' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.testMap && window.testMap.getZoom())).toBe(16);
  const bikeView = await page.evaluate(() => window.testMap.getCenter());
  expect(Math.abs(bikeView.lat - view.lat)).toBeLessThan(0.000011);
  expect(Math.abs(bikeView.lng - view.lng)).toBeLessThan(0.000011);
  expect(new URL(page.url()).search).toBe('');
  await expect(page.getByRole('link', { name: 'Bike map' })).toHaveAttribute('aria-current', 'page');
});

for (const path of ['/map/', '/parking/']) {
  test(`hides the map switcher inside an iframe at ${path}, even with embed=0`, async ({ page }) => {
    await page.route('**/switcher-iframe-test', route => route.fulfill({
      contentType: 'text/html',
      body: `<iframe src="${path}?embed=0&legend=closed" title="Map"></iframe>`
    }));
    await page.goto('/switcher-iframe-test');
    await expect(page.frameLocator('iframe').locator('#map-switcher')).toBeHidden();
  });
}

for (const [path, searchSelector] of [
  ['/map/?legend=open', '#place-search'],
  ['/parking/?legend=open', '.bp-search form']
]) {
  test(`places the Maps switcher beside search on desktop at ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(path);
    const nav = page.getByRole('navigation', { name: 'Maps' });
    const search = page.locator(searchSelector);
    await expect(nav).toBeVisible();
    await expect(search).toBeVisible();
    const navBox = await nav.boundingBox();
    const searchBox = await search.boundingBox();
    expect(navBox.x + navBox.width).toBeLessThanOrEqual(searchBox.x);
  });

  test(`places the Maps switcher above search and keeps map controls visible on phones at ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const isParking = path.startsWith('/parking/');
    await page.goto(isParking ? '/parking/?legend=closed' : path);
    const nav = page.getByRole('navigation', { name: 'Maps' });
    const search = page.locator(searchSelector);
    await expect(nav).toBeInViewport();
    await expect(search).toBeInViewport();
    const navBox = await nav.boundingBox();
    const searchBox = await search.boundingBox();
    expect(navBox.y + navBox.height).toBeLessThanOrEqual(searchBox.y);
    expect(Math.abs(navBox.x - searchBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(navBox.width - searchBox.width)).toBeLessThanOrEqual(1);
    if (isParking) {
      const titleBox = await page.locator('#bp-title').boundingBox();
      expect(Math.abs(navBox.x - titleBox.x)).toBeLessThanOrEqual(1);
      await page.locator('.bp-legend-toggle').click();
      const key = page.locator('.bp-legend.is-open');
      await expect(key).toBeVisible();
      expect(boxesOverlap(await nav.boundingBox(), await key.boundingBox())).toBe(false);
      await page.getByRole('checkbox', { name: 'Covered or indoor only' }).check();
      await nav.getByRole('link', { name: 'Bike map' }).click({ trial: true });
    } else {
      expect(boxesOverlap(navBox, await page.locator('#map-key').boundingBox())).toBe(false);
    }
    for (const link of await nav.locator('a').all()) await expect(link).toHaveCSS('min-height', '44px');
    await expect(page.locator('.leaflet-control-zoom-in')).toBeInViewport();
    await expect(page.locator('.leaflet-control-attribution')).toBeInViewport();
  });
}

for (const path of ['/map/?legend=open', '/parking/?legend=open']) {
  test(`keeps the Maps switcher, zoom controls, and attribution visible on short screens at ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto(path);
    const nav = page.getByRole('navigation', { name: 'Maps' });
    await expect(nav).toBeInViewport();
    await expect(page.locator('.leaflet-control-zoom-in')).toBeInViewport();
    await expect(page.locator('.leaflet-control-attribution')).toBeInViewport();
    const navBox = await nav.boundingBox();
    if (path.startsWith('/map/')) {
      const keyBox = await page.locator('#map-key').boundingBox();
      expect(navBox.x + navBox.width).toBeLessThanOrEqual(keyBox.x);
    } else {
      const searchBox = await page.locator('.bp-search form').boundingBox();
      const keyBox = await page.locator('.bp-legend').boundingBox();
      expect(navBox.x + navBox.width).toBeLessThanOrEqual(keyBox.x);
      expect(searchBox.x + searchBox.width).toBeLessThanOrEqual(keyBox.x);
    }
  });
}

for (const path of ['/map/', '/parking/']) {
  test(`shows the high-contrast focus ring on the active Maps link at ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.keyboard.press('Tab');
    const activeLink = page.locator('#map-switcher a[aria-current="page"]');
    await activeLink.focus();
    await expect(activeLink).toHaveCSS('outline-color', 'rgb(255, 255, 255)');
    expect(await activeLink.evaluate(link => getComputedStyle(link).boxShadow)).toContain('rgb(18, 78, 121)');
  });
}
