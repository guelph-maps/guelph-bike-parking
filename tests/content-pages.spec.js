const { test, expect } = require('@playwright/test');

// Add /about/ here when it arrives.
const contentPages = [
  { path: '/embed/', current: 'page' },
  { path: '/embed/parking/', current: 'true' }
];

for (const { path, current } of contentPages) {
  test(`${path} has the shared header and footer`, async ({ page }) => {
    await page.goto(path);

    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: 'guelph.bike' })).toHaveAttribute('href', '/');
    const nav = header.getByRole('navigation', { name: 'Site' });
    await expect(nav.getByRole('link')).toHaveText(['Map', 'Embed', 'About']);
    const embed = nav.getByRole('link', { name: 'Embed' });
    await expect(embed).toHaveAttribute('aria-current', current);
    await expect(embed).toHaveAttribute('href', '/embed/');

    const footer = page.getByRole('contentinfo');
    await expect(footer.getByRole('link', { name: 'OpenStreetMap contributors' }))
      .toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    await expect(footer.getByRole('link', { name: 'hello@guelph.bike' })).toHaveAttribute('href', 'mailto:hello@guelph.bike');
    await expect(footer.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/about/#privacy');
    await expect(footer.getByRole('link', { name: 'Source code' }))
      .toHaveAttribute('href', 'https://github.com/guelph-maps/guelph-bike-parking');
    const mastodon = footer.getByRole('link', { name: 'Mastodon', exact: true });
    await expect(mastodon)
      .toHaveAttribute('href', 'https://mstdn.ca/@guelphbike');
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
  await page.getByRole('checkbox', { name: 'Covered or indoor only' }).check();
  await page.getByRole('radio', { name: 'Downtown' }).check();
  const query = '?covered=1&lat=43.5446&lng=-80.2489&zoom=16';
  await expect(page.locator('#preview')).toHaveAttribute('src', `${new URL('/parking/', page.url()).href}${query}`);
  await expect(page.frameLocator('#preview').locator('.leaflet-container')).toBeVisible();
  const code = await page.getByRole('textbox', { name: 'Embed code' }).inputValue();
  expect(code).toContain(`src="https://guelph.bike/parking/${query}"`);
  expect(code).toContain('href="https://guelph.bike/parking/"');
  expect(code).toContain('referrerpolicy="strict-origin-when-cross-origin"');
  await page.getByRole('button', { name: 'Copy code' }).click();
  await expect(page.getByRole('status')).toHaveText('Embed code copied to clipboard.');
  expect(await page.evaluate(() => window.copiedEmbedCode)).toBe(code);
});

for (const path of ['/', '/parking/']) {
  test(`map page ${path} has no content-page header or footer`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.locator('.site-header, .site-footer')).toHaveCount(0);
    await expect(page.locator('link[href="/css/site.css"]')).toHaveCount(0);
  });
}
