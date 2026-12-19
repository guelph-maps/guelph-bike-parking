const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

const contentPages = [
  { path: '/embed/', name: 'Embed', current: 'page' },
  { path: '/embed/parking/', name: 'Embed', current: 'true' },
  { path: '/about/', name: 'About', current: 'page' }
];

for (const { path, name, current } of contentPages) {
  test(`${path} has metadata for search and link previews`, async ({ page }) => {
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(response.ok()).toBe(true);
    const url = `https://guelph.bike${path}`;
    const title = await page.title();
    expect(title).toMatch(/\S/);
    const description = page.locator('meta[name="description"]');
    await expect(description).toHaveAttribute('content', /\S/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', url);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', url);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', title);
    await expect(page.locator('meta[property="og:description"]'))
      .toHaveAttribute('content', await description.getAttribute('content'));
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /^https:\/\/guelph\.bike\/.+/);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  });

  test(`${path} has the shared header and footer`, async ({ page }) => {
    await page.goto(path);

    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: 'guelph.bike' })).toHaveAttribute('href', '/');
    const nav = header.getByRole('navigation', { name: 'Site' });
    await expect(nav.getByRole('link')).toHaveText(['Map', 'Embed', 'About']);
    await expect(nav.getByRole('link', { name })).toHaveAttribute('aria-current', current);
    await expect(nav.getByRole('link', { name: 'Embed' })).toHaveAttribute('href', '/embed/');

    const footer = page.getByRole('contentinfo');
    await expect(footer.getByRole('link', { name: 'OpenStreetMap contributors' }))
      .toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    await expect(footer.getByRole('link', { name: 'hello@guelph.bike' })).toHaveAttribute('href', 'mailto:hello@guelph.bike');
    await expect(footer.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/about/#privacy');
    await expect(footer.getByRole('link', { name: 'Source code' }))
      .toHaveAttribute('href', 'https://github.com/guelph-maps/guelph-bike-parking');
    const mastodon = footer.getByRole('link', { name: 'Mastodon', exact: true });
    await expect(mastodon)
      .toHaveAttribute('href', 'https://mastodon.social/@guelph.bike@bsky.brid.gy');
    const bluesky = footer.getByRole('link', { name: 'Bluesky', exact: true });
    await expect(bluesky)
      .toHaveAttribute('href', 'https://bsky.app/profile/guelph.bike');
    for (const link of [mastodon, bluesky]) {
      await expect(link).toHaveText('');
      const { width, height } = await link.boundingBox();
      expect(width).toBeGreaterThanOrEqual(44);
      expect(height).toBeGreaterThanOrEqual(44);
    }

    for (const name of ['hello@guelph.bike', 'Mastodon', 'Bluesky']) {
      const link = footer.getByRole('link', { name, exact: true });
      await expect(link).toHaveAccessibleName(name);
      await expect(link.locator('svg')).toHaveAttribute('aria-hidden', 'true');
      await expect(link.locator('svg')).toHaveAttribute('focusable', 'false');
    }
  });

  test(`${path} keeps the footer on one row when there is room`, async ({ page }) => {
    await page.setViewportSize({ width: 960, height: 800 });
    await page.goto(path);

    const links = page.getByRole('contentinfo').getByRole('link');
    const centres = await links.evaluateAll(links => links.map(link => {
      const { top, height } = link.getBoundingClientRect();
      return top + height / 2;
    }));
    expect(Math.max(...centres) - Math.min(...centres)).toBeLessThanOrEqual(2);
  });

  test(`${path} groups the footer into two rows at 390 px`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);

    const footer = page.getByRole('contentinfo');
    const primaryRow = footer.locator('.footer-primary-links a');
    const socialRow = footer.locator('.footer-social-links a, .footer-credit a');
    const centres = await Promise.all(
      [primaryRow, socialRow].map(row => row.evaluateAll(links => links.map(link => {
        const { top, height } = link.getBoundingClientRect();
        return top + height / 2;
      })))
    );
    for (const rowCentres of centres) {
      expect(Math.max(...rowCentres) - Math.min(...rowCentres)).toBeLessThanOrEqual(2);
    }
    expect(Math.max(...centres[0])).toBeLessThan(Math.min(...centres[1]));
  });

  test(`${path} works by keyboard and fits a 320 px screen`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(path);

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    const header = page.getByRole('banner');
    for (const name of ['guelph.bike', 'Map', 'Embed', 'About']) {
      await page.keyboard.press('Tab');
      const link = header.getByRole('link', { name, exact: true });
      await expect(link).toBeFocused();
      await expect(link).toBeInViewport();
      const outline = await link.evaluate(el => getComputedStyle(el).outlineStyle);
      expect(outline).not.toBe('none');
    }

    const footer = page.getByRole('contentinfo');
    expect((await footer.boundingBox()).height).toBeLessThanOrEqual(132);
    for (const name of ['Mastodon', 'Bluesky']) {
      const { width, height } = await footer.getByRole('link', { name, exact: true }).boundingBox();
      expect(width).toBeGreaterThanOrEqual(44);
      expect(height).toBeGreaterThanOrEqual(44);
    }
    await footer.getByRole('link', { name: 'Privacy', exact: true }).focus();
    for (const name of ['Source code', 'hello@guelph.bike', 'Mastodon', 'Bluesky', 'OpenStreetMap contributors']) {
      await page.keyboard.press('Tab');
      const link = footer.getByRole('link', { name, exact: true });
      await expect(link).toBeFocused();
      await expect(link).toBeInViewport();
      const outline = await link.evaluate(el => getComputedStyle(el).outlineStyle);
      expect(outline).not.toBe('none');
    }
  });
}

test('the embed landing page leads to the builder and legacy links keep their suffix', async ({ page }) => {
  await page.goto('/embed/');
  await page.getByRole('link', { name: 'Embed the bike parking map' }).click();
  await expect(page).toHaveURL(/\/embed\/parking\/$/);
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByText('Bike parking')).toBeVisible();
  const response = await page.request.get('/embed.html');
  expect(response.ok()).toBe(true);
  expect(await response.text()).toContain('<link rel="canonical" href="https://guelph.bike/embed/parking/">');
  await page.goto('/embed.html?example=1#link-parameters');
  await expect(page).toHaveURL(/\/embed\/parking\/\?example=1#link-parameters$/);
  await expect(page.locator('#link-parameters')).toBeVisible();
});

test('the builder previews locally and generates production code with matching options', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.copiedEmbedCode = text; } }
    });
  });
  await page.goto('/embed/parking/');
  await expect(page.locator('#preview')).toHaveAttribute('src', `${new URL('/parking/', page.url()).href}?builder-preview=1`);
  expect(await page.getByRole('textbox', { name: 'Embed code' }).inputValue()).not.toContain('builder-preview');
  await page.getByRole('checkbox', { name: 'Covered or indoor only' }).check();
  await page.getByRole('radio', { name: 'Downtown' }).check();
  const query = '?covered=1&lat=43.5446&lng=-80.2489&zoom=16';
  await expect(page.locator('#preview')).toHaveAttribute('src', `${new URL('/parking/', page.url()).href}${query}&builder-preview=1`);
  await expect(page.frameLocator('#preview').locator('.leaflet-container')).toBeVisible();
  await expect(page.frameLocator('#preview').locator('#bp-title a')).not.toHaveAttribute('href', /builder-preview/);
  const code = await page.getByRole('textbox', { name: 'Embed code' }).inputValue();
  expect(code).toContain(`src="https://guelph.bike/parking/${query}"`);
  expect(code).not.toContain('builder-preview');
  expect(code).toContain('href="https://guelph.bike/parking/"');
  expect(code).toContain('referrerpolicy="strict-origin-when-cross-origin"');
  await page.getByRole('button', { name: 'Copy code' }).click();
  await expect(page.getByRole('status')).toHaveText('Embed code copied to clipboard.');
  expect(await page.evaluate(() => window.copiedEmbedCode)).toBe(code);
});

test('About page links to the privacy section and fits at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const response = await page.goto('/about/#privacy');
  expect(response.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Privacy', exact: true })).toHaveAttribute('id', 'privacy');
  await expect(page.getByRole('heading', { name: 'About guelph.bike' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'bike parking map', exact: true })).toHaveAttribute('href', '/parking/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('About page contents links can be followed by keyboard at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/about/');
  const contents = page.getByRole('navigation', { name: 'On this page' });
  const destinations = [
    ['Maps', 'maps', 'Maps'],
    ['Map corrections', 'corrections', 'Map data and corrections'],
    ['Accessibility', 'accessibility', 'Accessibility'],
    ['Contact', 'contact', 'Contact'],
    ['Privacy', 'privacy', 'Privacy'],
    ['Credits', 'credits', 'Credits and licences']
  ];
  await expect(contents.getByRole('link')).toHaveText(destinations.map(([label]) => label));
  await expect(page.locator('main h2')).toHaveText(destinations.map(([, , heading]) => heading));
  for (const [label, id, heading] of destinations) {
    const link = contents.getByRole('link', { name: label, exact: true });
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    const target = page.getByRole('heading', { name: heading, exact: true });
    await expect(target).toHaveAttribute('id', id);
    await expect(target).toBeInViewport();
  }
});

test('About page links to the bike parking correction form', async ({ page }) => {
  await page.goto('/about/');
  await expect(page.getByRole('link', { name: 'send us a correction' }))
    .toHaveAttribute('href', 'https://github.com/guelph-maps/guelph-bike-parking/issues/new?template=bike-parking-correction.yml');
});

test('About page links to bicycle parking guidance and mapping apps', async ({ page }) => {
  await page.goto('/about/#corrections');
  for (const [name, url] of [
    ['guide to mapping bicycle parking', 'https://wiki.openstreetmap.org/wiki/Tag:amenity%3Dbicycle_parking'],
    ['Every Door', 'https://every-door.app/'],
    ['StreetComplete', 'https://streetcomplete.app/']
  ]) {
    await expect(page.getByRole('link', { name, exact: true })).toHaveAttribute('href', url);
  }
});

test('About page explains when search and location information can be shared', async ({ page }) => {
  await page.goto('/about/#privacy');
  const main = page.getByRole('main');
  await expect(main.getByText(/at least three characters, pause/)).toContainText("You don't have to press Enter");
  await expect(main.getByText(/The street map uses images/)).toContainText('the bike map fails to load');
  await expect(main.getByText(/where to put the dot/)).toContainText('tell OpenStreetMap roughly where you are');
});

test('beta marking handles all content pages and older builds without them', () => {
  const site = mkdtempSync(path.join(tmpdir(), 'parking-beta-'));
  try {
    const html = '<title>Page</title>\n  <link rel="canonical" href="https://guelph.bike/">';
    for (const file of ['index.html', 'embed.html']) writeFileSync(path.join(site, file), html);
    writeFileSync(path.join(site, 'manifest.webmanifest'), JSON.stringify({ name: 'Parking', short_name: 'Parking', id: '/', start_url: './' }));
    const markBeta = path.join(__dirname, '../scripts/mark-beta.mjs');
    execFileSync(process.execPath, [markBeta, site]);
    const manifest = JSON.parse(readFileSync(path.join(site, 'manifest.webmanifest'), 'utf8'));
    expect(manifest.id).toBe('/');
    expect(manifest.start_url).toBe('./');

    for (const dir of ['parking', 'map', 'embed/parking', 'about']) mkdirSync(path.join(site, dir), { recursive: true });
    const pages = ['parking/index.html', 'map/index.html', 'embed/index.html', 'embed/parking/index.html', 'about/index.html'];
    for (const file of pages) writeFileSync(path.join(site, file), html);
    execFileSync(process.execPath, [markBeta, site]);
    for (const file of pages) {
      const page = readFileSync(path.join(site, file), 'utf8');
      expect(page).toContain('<title>Page (Beta)</title>');
      expect(page).toContain('<meta name="robots" content="noindex">');
      expect(page).not.toContain('rel="canonical"');
    }
  } finally {
    rmSync(site, { recursive: true, force: true });
  }
});

for (const path of ['/', '/parking/']) {
  test(`map page ${path} has no content-page header or footer`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.locator('.site-header, .site-footer')).toHaveCount(0);
    await expect(page.locator('link[href="/css/site.css"]')).toHaveCount(0);
  });
}
