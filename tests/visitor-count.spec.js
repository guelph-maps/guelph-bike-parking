const { test, expect } = require('@playwright/test');

const markers = '.leaflet-marker-pane .bp-marker, .leaflet-marker-pane .bp-cluster';
const counterSettings = 'script[data-goatcounter]';

// Map tiles and data may still be loading through the proxy routes when a test ends.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

// Serve this checkout as a public site so the hostname-based counter switches on,
// and block the real counter so tests never send a visit.
async function serveAs(page, baseURL, origin, noReferrer = false) {
  await page.route(`${origin}/**`, async route => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: baseURL + url.pathname + url.search });
    const headers = response.headers();
    if (noReferrer && url.pathname === '/embed/parking/') headers['referrer-policy'] = 'no-referrer';
    await route.fulfill({ response, headers });
  });
  await page.route('https://gc.zgo.at/**', route => route.abort());
}

async function settingsIn(target) {
  return JSON.parse(await target.locator(counterSettings).getAttribute('data-goatcounter-settings'));
}

for (const [origin, path, expected] of [
  ['https://guelph.bike', '/', '/guelph.bike/'],
  ['https://guelph.bike', '/parking/', '/guelph.bike/parking/'],
  ['https://beta.guelph.bike', '/', '/beta.guelph.bike/'],
  ['https://beta.guelph.bike', '/parking/', '/beta.guelph.bike/parking/']
]) {
  test(`counts ${origin}${path} as ${expected} and still loads with the counter blocked`, async ({ page, baseURL }) => {
    await serveAs(page, baseURL, origin);
    await page.goto(`${origin}${path}?search=0`);
    await expect(page.locator(markers).first()).toBeVisible();
    expect(await settingsIn(page)).toEqual({ path: expected, referrer: '' });
  });
}

test('counts an embedded map under its own path with only the embedding hostname', async ({ page, baseURL }) => {
  await serveAs(page, baseURL, 'https://beta.guelph.bike');
  await page.route('https://example.org/**', route => route.fulfill({
    contentType: 'text/html',
    body: '<iframe src="https://beta.guelph.bike/parking/?search=0" title="Parking map" width="600" height="400"></iframe>'
  }));
  await page.goto('https://example.org/news/a-private-page?id=123');

  const frame = page.frameLocator('iframe');
  await expect(frame.locator(markers).first()).toBeVisible();
  expect(await settingsIn(frame)).toEqual({
    path: '/beta.guelph.bike/parking/ (embedded)',
    allow_frame: true,
    referrer: 'example.org'
  });
});

test('counts an external embed even when its referrer is suppressed', async ({ page, baseURL }) => {
  await serveAs(page, baseURL, 'https://guelph.bike');
  await page.route('https://example.org/**', route => route.fulfill({
    contentType: 'text/html',
    body: '<iframe src="https://guelph.bike/parking/?search=0" referrerpolicy="no-referrer" title="Parking map" width="600" height="400"></iframe>'
  }));
  await page.goto('https://example.org/');

  const frame = page.frameLocator('iframe');
  await expect(frame.locator(markers).first()).toBeVisible();
  expect(await settingsIn(frame)).toEqual({
    path: '/guelph.bike/parking/ (embedded)',
    allow_frame: true,
    referrer: ''
  });
});

test('counts a standalone visit without the referring page path or query', async ({ page, baseURL }) => {
  await serveAs(page, baseURL, 'https://guelph.bike');
  await page.route('https://example.org/**', route => route.fulfill({
    contentType: 'text/html',
    headers: { 'Referrer-Policy': 'unsafe-url' },
    body: '<a href="https://guelph.bike/parking/?search=0">Parking map</a>'
  }));
  const referrer = 'https://example.org/news/a-private-page?id=123';
  await page.goto(referrer);
  await page.getByRole('link', { name: 'Parking map' }).click();

  await expect(page.locator(markers).first()).toBeVisible();
  expect(await page.evaluate(() => document.referrer)).toBe(referrer);
  expect(await settingsIn(page)).toEqual({ path: '/guelph.bike/parking/', referrer: 'example.org' });
});

test('does not count the embed builder preview on the same site', async ({ page, baseURL }) => {
  await serveAs(page, baseURL, 'https://guelph.bike');
  await page.goto('https://guelph.bike/embed/parking/');

  const frame = page.frameLocator('#preview');
  await expect(frame.locator(markers).first()).toBeVisible();
  await expect(frame.locator(counterSettings)).toHaveCount(0);
});

test('does not count the builder preview when its referrer is suppressed', async ({ page, baseURL }) => {
  await serveAs(page, baseURL, 'https://guelph.bike', true);
  await page.goto('https://guelph.bike/embed/parking/');

  const frame = page.frameLocator('#preview');
  await expect(frame.locator(markers).first()).toBeVisible();
  expect(await frame.locator('body').evaluate(() => document.referrer)).toBe('');
  await expect(frame.locator(counterSettings)).toHaveCount(0);
});

test('counts a same-site embed that is not a builder preview', async ({ page, baseURL }) => {
  await serveAs(page, baseURL, 'https://guelph.bike');
  await page.route('https://guelph.bike/another-page', route => route.fulfill({
    contentType: 'text/html',
    body: '<iframe src="/parking/?search=0" title="Parking map" width="600" height="400"></iframe>'
  }));
  await page.goto('https://guelph.bike/another-page');

  const frame = page.frameLocator('iframe');
  await expect(frame.locator(markers).first()).toBeVisible();
  expect(await settingsIn(frame)).toEqual({
    path: '/guelph.bike/parking/ (embedded)',
    allow_frame: true,
    referrer: 'guelph.bike'
  });
});

test('counts a standalone map even if the preview parameter is present', async ({ page, baseURL }) => {
  await serveAs(page, baseURL, 'https://guelph.bike');
  await page.goto('https://guelph.bike/parking/?builder-preview=1');
  await expect(page.locator(markers).first()).toBeVisible();
  expect(await settingsIn(page)).toEqual({ path: '/guelph.bike/parking/', referrer: '' });
});

test('does not count local runs', async ({ page }) => {
  await page.goto('/?search=0');
  await expect(page.locator(markers).first()).toBeVisible();
  await expect(page.locator(counterSettings)).toHaveCount(0);
});
