const { test, expect } = require('@playwright/test');

test.use({ serviceWorkers: 'block' });

test('renders parking clusters without waiting for their animation stylesheet', async ({ page, browserName }) => {
  let releaseStylesheet;
  const pendingStylesheet = new Promise(resolve => { releaseStylesheet = resolve; });
  await page.route('**/MarkerCluster.css', async route => {
    await pendingStylesheet;
    await route.continue();
  });

  let response;
  try {
    await page.goto('/parking/?legend=closed&lat=43.5448&lng=-80.2482&zoom=12', { waitUntil: 'commit' });
    await expect(page.locator('.bp-cluster').first()).toBeVisible();
    if (browserName === 'chromium') {
      await expect.poll(() => page.evaluate(() => performance.getEntriesByName('first-contentful-paint').length)).toBe(1);
    }
    response = page.waitForResponse('**/MarkerCluster.css');
  } finally {
    releaseStylesheet();
  }
  expect((await response).ok()).toBe(true);
});

async function showParking(page, properties, options = '') {
  const features = properties.map((props, i) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [-80.2482 + i * 0.000001, 43.5448] },
    properties: { osm: `node/${i + 1}`, ...props }
  }));
  await page.route('**/data/bike-parking.geojson', route => route.fulfill({
    json: { type: 'FeatureCollection', features }
  }));
  await page.goto(`/index.html?legend=closed&lat=43.5448&lng=-80.2482&zoom=12${options}`);
}

test('individual markers have descriptive accessible names and open by keyboard', async ({ page }) => {
  await showParking(page, [
    { type: 'stands', capacity: 4, covered: 'yes', name: 'Library & café' },
    { type: 'rack', capacity: null }
  ], '&cluster=0');

  const marker = page.getByRole('button', { name: 'Library & café: Bike stands, 4 spaces, covered', exact: true });
  await expect(marker).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rack, capacity not recorded', exact: true })).toBeVisible();
  await marker.focus();
  await marker.press('Enter');
  await expect(page.locator('.leaflet-popup')).toContainText('Library & café');
});

test('mixed clusters retain descriptive names after zooming and filtering', async ({ page }) => {
  await showParking(page, [
    { type: 'rack', capacity: 5, covered: 'yes' },
    { type: 'rack', capacity: 3 },
    { type: 'stands', capacity: 4 },
    { type: 'stands', capacity: 2 }
  ]);
  const clusterName = /^4 locations, 14 bike spaces, some covered: (?=.*Rack ×2 \(8\))(?=.*Bike stands ×2 \(6\)).*$/;
  let cluster = page.getByRole('button', { name: clusterName, exact: true });
  await expect(cluster).toBeVisible();

  await page.locator('.bp-legend-toggle').click();
  await page.getByRole('checkbox', { name: /^Rack / }).uncheck();
  await expect(page.getByRole('button', { name: '2 locations, 6 bike spaces: Bike stands ×2 (6)', exact: true })).toBeVisible();
  await page.getByRole('checkbox', { name: /^Rack / }).check();
  await page.locator('.bp-legend-toggle').click();
  await expect(cluster).toBeVisible();
  await cluster.focus();
  await cluster.press('Enter');
  await expect(page).not.toHaveURL(/#12\//);
  cluster = page.getByRole('button', { name: clusterName, exact: true });
  await expect(cluster).toBeVisible();
  await page.goto('/index.html?legend=closed&lat=43.5448&lng=-80.2482&zoom=17');
  cluster = page.getByRole('button', { name: clusterName, exact: true });
  await expect(cluster.locator('.bp-mixed')).toBeVisible();
});

test('single-type stacks expose their cluster description', async ({ page }) => {
  await showParking(page, [{ type: 'rack', capacity: null }, { type: 'rack', capacity: null }]);
  await expect(page.getByRole('button', {
    name: '2 locations: Rack ×2',
    exact: true
  })).toBeVisible();
});

test('summarises and resets filters while excluding unknown capacities from totals', async ({ page }) => {
  await showParking(page, [
    { type: 'stands', capacity: 4 },
    { type: 'rack', capacity: 3, covered: 'yes' },
    { type: 'rack', capacity: null }
  ], '&cluster=0');
  await page.locator('.bp-legend-toggle').click();

  const covered = page.getByRole('checkbox', { name: 'Covered or indoor only' });
  const rack = page.getByRole('checkbox', { name: /^Rack / });
  await expect(page.locator('.bp-legend-total')).toHaveText('7 spaces');
  await expect(page.locator('.bp-type-heading')).toContainText('Spaces');
  await expect(page.locator('#bp-count-note')).toHaveCount(0);
  await expect(page.locator('.bp-types li[data-type="rack"] .bp-type-count')).toHaveAttribute('title', '2 locations, 3 spaces');
  await expect(rack).not.toHaveAttribute('aria-describedby', 'bp-count-note');
  await covered.focus();
  await covered.press('Space');
  await rack.uncheck();
  await expect(page.locator('.bp-filter-summary')).toHaveText('Covered or indoor only. Hidden types: Rack.');
  await expect(page.locator('.bp-legend-total')).toHaveText('0 spaces');
  await expect(page.locator('.bp-legend-filtered')).toBeVisible();

  const reset = page.getByRole('button', { name: 'Reset filters' });
  await reset.focus();
  await reset.press('Enter');
  await expect(covered).not.toBeChecked();
  await expect(covered).toBeFocused();
  await expect(rack).toBeChecked();
  await expect(reset).toBeHidden();
  await expect(page.locator('.bp-filter-summary')).toBeEmpty();
  await expect(page.locator('.bp-legend-total')).toHaveText('7 spaces');
  await expect(page.getByRole('button', { name: 'Rack, capacity not recorded', exact: true })).toBeVisible();
});

test('reset clears filters supplied by the initial URL', async ({ page }) => {
  await showParking(page, [
    { type: 'stands', capacity: 4 },
    { type: 'rack', capacity: 3, covered: 'yes' }
  ], '&cluster=0&types=rack&covered=1');
  await page.locator('.bp-legend-toggle').click();
  await expect(page.locator('.bp-filter-summary')).toContainText('Covered or indoor only');
  await expect(page.locator('.bp-filter-summary')).toContainText('Bike stands');
  await expect(page.locator('.bp-legend-total')).toHaveText('3 spaces');
  await page.getByRole('button', { name: 'Reset filters' }).click();
  await expect(page.locator('.bp-legend-total')).toHaveText('7 spaces');
  await expect(page.getByRole('checkbox', { name: /^Bike stands / })).toBeChecked();
});
