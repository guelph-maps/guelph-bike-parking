const { test, expect } = require('@playwright/test');

// Add /embed/, /embed/parking/ and /about/ here as they arrive.
const contentPages = [{ path: '/embed.html', current: 'Embed' }];

for (const { path, current } of contentPages) {
  test(`${path} has the shared header and footer`, async ({ page }) => {
    await page.goto(path);

    const header = page.getByRole('banner');
    await expect(header.getByRole('link', { name: 'guelph.bike' })).toHaveAttribute('href', '/');
    const nav = header.getByRole('navigation', { name: 'Site' });
    await expect(nav.getByRole('link')).toHaveText(['Map', 'Embed', 'About']);
    await expect(nav.locator('[aria-current="page"]')).toHaveText([current]);

    const footer = page.getByRole('contentinfo');
    await expect(footer.getByRole('link', { name: 'OpenStreetMap contributors' }))
      .toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    await expect(footer.getByRole('link', { name: 'hello@guelph.bike' })).toHaveAttribute('href', 'mailto:hello@guelph.bike');
    await expect(footer.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/about/#privacy');
    await expect(footer.getByRole('link', { name: 'Source code' }))
      .toHaveAttribute('href', 'https://github.com/guelph-maps/guelph-bike-parking');
    const mastodon = footer.getByRole('link', { name: 'Mastodon (placeholder)', exact: true });
    await expect(mastodon)
      .toHaveAttribute('href', 'https://example.invalid/mastodon');
    const bluesky = footer.getByRole('link', { name: 'Bluesky', exact: true });
    await expect(bluesky)
      .toHaveAttribute('href', 'https://bsky.app/profile/guelph.bike');
    for (const link of [mastodon, bluesky]) {
      await expect(link).toHaveText('');
      const { width, height } = await link.boundingBox();
      expect(width).toBeGreaterThanOrEqual(44);
      expect(height).toBeGreaterThanOrEqual(44);
    }
    for (const name of ['hello@guelph.bike', 'Mastodon (placeholder)', 'Bluesky']) {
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

    const widest = await page.locator('.site-header *, .site-footer *')
      .evaluateAll(els => Math.max(...els.map(el => el.getBoundingClientRect().right)));
    expect(widest).toBeLessThanOrEqual(320);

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
    for (const name of ['Mastodon (placeholder)', 'Bluesky']) {
      const { width, height } = await footer.getByRole('link', { name, exact: true }).boundingBox();
      expect(width).toBeGreaterThanOrEqual(44);
      expect(height).toBeGreaterThanOrEqual(44);
    }
    await footer.getByRole('link', { name: 'Privacy', exact: true }).focus();
    for (const name of ['Source code', 'hello@guelph.bike', 'Mastodon (placeholder)', 'Bluesky', 'OpenStreetMap contributors']) {
      await page.keyboard.press('Tab');
      const link = footer.getByRole('link', { name, exact: true });
      await expect(link).toBeFocused();
      await expect(link).toBeInViewport();
      const outline = await link.evaluate(el => getComputedStyle(el).outlineStyle);
      expect(outline).not.toBe('none');
    }
  });
}

for (const path of ['/', '/parking/']) {
  test(`map page ${path} has no content-page header or footer`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.locator('.site-header, .site-footer')).toHaveCount(0);
    await expect(page.locator('link[href="/css/site.css"]')).toHaveCount(0);
  });
}
