const { test, expect } = require('@playwright/test');

test('keeps the single page heading outside the application map', async ({ page }) => {
  await page.goto('/index.html?legend=closed');

  const heading = page.locator('#bp-title h1');
  await expect(page.locator('h1')).toHaveCount(1);
  await expect(heading).toHaveText('Guelph Bike Parking');
  expect(await heading.evaluate(el => el.closest('#map'))).toBeNull();
  await expect(page.locator('#bp-title .bp-about-btn')).toBeVisible();
});

test('allows zooming out to 11.5, but no further', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/index.html?legend=closed&lat=43.5448&lng=-80.2482&zoom=13');
  const zoomOut = page.locator('.leaflet-control-zoom-out');
  await zoomOut.click();
  await expect(page).toHaveURL(/#12\//);
  await zoomOut.click();
  await expect(page).toHaveURL(/#11\.5\//);
  await expect(zoomOut).toHaveClass(/leaflet-disabled/);
});

test('opens the static About dialog from the title and keyboard button', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/index.html?legend=closed&lat=43.5448&lng=-80.2482&zoom=13');
  await expect(page.locator('.bp-marker, .bp-cluster').first()).toBeVisible();

  await page.locator('#bp-title h1').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.bp-about-count')).toHaveText(/\d[\d,]* locations and \d[\d,]* counted spaces/);
  const addLink = new URL(await dialog.locator('.bp-about-add').getAttribute('href'));
  const coordinates = addLink.hash.replace('#map=17/', '').split('/').map(Number);
  expect(addLink.origin).toBe('https://www.openstreetmap.org');
  expect(coordinates[0]).toBeCloseTo(43.5448, 3);
  expect(coordinates[1]).toBeCloseTo(-80.2482, 3);
  const release = process.env.PARKING_TEST_RELEASE;
  await expect(dialog.locator('.bp-release-line')).toContainText(
    release ? `Version ${release}, released` : /Version unknown|Development copy/
  );
  await expect(dialog.getByRole('button', { name: 'Clear cache & reload' })).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'About guelph.bike' })).toHaveAttribute('href', '/about/');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();

  const button = page.getByRole('button', { name: 'About this map', exact: true });
  await button.focus();
  await button.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});

test('keeps release notifications and update actions in the static About dialog', async ({ page }) => {
  await page.addInitScript(() => {
    let build = 'v1';
    const serviceWorker = new EventTarget();
    serviceWorker.controller = {
      postMessage(message, ports) {
        ports[0].postMessage({ build, date: '2026-11-17' });
      }
    };
    serviceWorker.register = async () => ({
      update: async () => {},
      unregister: async () => true
    });
    Object.defineProperty(navigator, 'serviceWorker', { value: serviceWorker });
    window.testNewRelease = () => {
      build = 'v2';
      serviceWorker.dispatchEvent(new Event('controllerchange'));
    };
  });
  await page.goto('/index.html?legend=closed');
  await page.locator('#bp-title h1').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.bp-release-line')).toContainText('Version v1');
  await page.evaluate(() => window.testNewRelease());
  await expect(dialog.locator('.bp-release-new')).toContainText('Version v2 is ready.');
  await expect(page.locator('.bp-about-dot')).toBeVisible();

  await Promise.all([
    page.waitForEvent('load'),
    dialog.getByRole('button', { name: 'Update now' }).click()
  ]);
  await page.locator('#bp-title h1').click();
  await expect(dialog).toBeVisible();
  await page.evaluate(async () => {
    const cache = await caches.open('data-v-test');
    await cache.put('/test-entry', new Response('cached'));
  });
  await Promise.all([
    page.waitForEvent('load'),
    dialog.getByRole('button', { name: 'Clear cache & reload' }).click()
  ]);
  expect(await page.evaluate(() => caches.keys())).not.toContain('data-v-test');
});

for (const [build, label, links] of [
  ['0.1.3-dev.abc1234', 'Version 0.1.3-dev (abc1234)', { abc1234: '/commit/abc1234' }],
  ['0.1.3-dev.abc1234.pr31', 'Version 0.1.3-dev (abc1234, #31)', { abc1234: '/commit/abc1234', '#31': '/pull/31' }]
]) {
  test(`links the commit${links['#31'] ? ' and pull request' : ''} of beta build ${build}`, async ({ page }) => {
    await page.addInitScript(build => {
      const serviceWorker = new EventTarget();
      serviceWorker.controller = {
        postMessage(message, ports) { ports[0].postMessage({ build, date: '2026-11-27' }); }
      };
      serviceWorker.register = async () => ({ update: async () => {}, unregister: async () => true });
      Object.defineProperty(navigator, 'serviceWorker', { value: serviceWorker });
    }, build);
    await page.goto('/index.html?legend=closed');
    await page.locator('#bp-title h1').click();
    const line = page.getByRole('dialog').locator('.bp-release-line');
    await expect(line).toContainText(`${label}, updated`);
    await expect(line.getByRole('link')).toHaveCount(Object.keys(links).length);
    for (const [text, path] of Object.entries(links)) {
      await expect(line.getByRole('link', { name: text, exact: true }))
        .toHaveAttribute('href', `https://github.com/guelph-maps/guelph-bike-parking${path}`);
    }
  });
}

test('keeps the mobile key above the title and search', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/index.html?legend=closed');

  async function expectAbove(selector, underneath) {
    await expect.poll(() => page.locator(selector).evaluate((el, underneath) => {
      const rect = el.getBoundingClientRect();
      const below = document.querySelector(underneath).getBoundingClientRect();
      const left = Math.max(rect.left, below.left);
      const right = Math.min(rect.right, below.right);
      const top = Math.max(rect.top, below.top);
      const bottom = Math.min(rect.bottom, below.bottom);
      return left < right && top < bottom &&
        el.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
    }, underneath)).toBe(true);
  }

  await page.locator('.bp-legend-toggle').click();
  await expectAbove('.bp-legend', '#bp-title');
  await expectAbove('.bp-legend', '.bp-search');
});

for (const viewport of [{ width: 320, height: 675 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`keeps the legend clear of map controls at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/index.html?legend=open');
    const legend = page.locator('.bp-legend');
    await expect(legend.locator('.bp-legend-key-title')).toHaveText('Map symbols');
    await expect(legend.locator('.bp-legend-help')).toBeVisible();
    await expect(legend.locator('.bp-legend-help p')).toHaveCount(5);
    const descriptions = legend.locator('.bp-legend-help p span:nth-child(2)');
    await expect(descriptions.nth(0)).toHaveText('Bike capacity');
    await expect(descriptions.nth(1)).toHaveText('All covered or indoors');
    await expect(descriptions.nth(2)).toHaveText('Some covered');
    await expect(descriptions.nth(3)).toHaveText('Spaces of same type');
    await expect(descriptions.nth(4)).toHaveText('Mixed types, zoom for details');
    await expect(legend.locator('.bp-legend-key summary')).toHaveCount(0);
    await expect(page.getByRole('checkbox', { name: 'Covered or indoor only' })).toBeInViewport();
    const panel = await legend.boundingBox();
    const layers = page.locator('.leaflet-control-layers-toggle');
    const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width &&
      a.y < b.y + b.height && b.y < a.y + a.height;
    expect(overlaps(panel, await layers.boundingBox())).toBe(false);
    if (viewport.width <= 390) {
      expect(panel.width * panel.height).toBeLessThan(viewport.width * viewport.height * 0.55);
    }
    await page.getByRole('checkbox', { name: 'Covered or indoor only' }).check();
    const filteredPanel = await legend.boundingBox();
    expect(overlaps(filteredPanel, await layers.boundingBox())).toBe(false);
    if (viewport.width <= 390) {
      expect((await page.getByRole('button', { name: 'Reset filters' }).boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
  });
}

test('keeps the first type and symbol key visible on small screens', async ({ page }) => {
  for (const viewport of [{ width: 320, height: 675 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/index.html?legend=open');
    await expect(page.locator('.bp-types li')).not.toHaveCount(0);
    const body = page.locator('.bp-legend-body');
    const visibleWithinBody = locator => locator.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const panel = el.closest('.bp-legend-body').getBoundingClientRect();
      return rect.top >= panel.top && rect.bottom <= panel.bottom;
    });
    await expect.poll(() => visibleWithinBody(page.locator('.bp-types li').first())).toBe(true);
    await expect.poll(() => visibleWithinBody(page.locator('.bp-legend-help p').last())).toBe(true);
    if (viewport.width === 844) {
      expect(await body.evaluate(el => el.clientHeight)).toBeGreaterThanOrEqual(250);
      expect(await page.locator('.bp-types li').evaluateAll(rows => {
        const panel = rows[0].closest('.bp-legend-body').getBoundingClientRect();
        return rows.filter(row => {
          const rect = row.getBoundingClientRect();
          return rect.top >= panel.top && rect.bottom <= panel.bottom;
        }).length;
      })).toBeGreaterThanOrEqual(5);
    }
  }
});

test.describe('compact portrait touch layout', () => {
  test.use({ hasTouch: true });

  for (const viewport of [
    { width: 320, height: 675, visibleTypes: 1 },
    { width: 390, height: 844, visibleTypes: 6 }
  ]) {
    test(`separates icons and exposes type filters at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/index.html?legend=open');
      await expect(page.locator('.bp-types li')).not.toHaveCount(0);
      const iconGaps = await page.locator('.bp-legend-help p').evaluateAll(rows => {
        const icons = rows.map(row => {
          const icon = row.querySelector('span > span');
          const rects = [icon.getBoundingClientRect()];
          const roof = icon.querySelector('.bp-roof');
          if (roof) rects.push(roof.getBoundingClientRect());
          return {
            top: Math.min(...rects.map(rect => rect.top)),
            bottom: Math.max(...rects.map(rect => rect.bottom))
          };
        });
        return icons.slice(1).map((icon, i) => icon.top - icons[i].bottom);
      });
      for (const gap of iconGaps) expect(gap).toBeGreaterThan(0);
      await expect.poll(() => page.locator('.bp-types li').evaluateAll(rows => {
        const body = rows[0].closest('.bp-legend-body').getBoundingClientRect();
        return rows.filter(row => {
          const rect = row.getBoundingClientRect();
          return rect.top >= body.top && rect.bottom <= body.bottom;
        }).length;
      })).toBeGreaterThanOrEqual(viewport.visibleTypes);
      const legend = await page.locator('.bp-legend').boundingBox();
      const layers = await page.locator('.leaflet-control-layers-toggle').boundingBox();
      expect(legend.y + legend.height).toBeLessThanOrEqual(layers.y);
      expect((await page.locator('.bp-types label').first().boundingBox()).height).toBe(36);
      expect((await page.locator('.bp-filter').boundingBox()).height).toBe(36);
      const filterSpacing = await page.locator('.bp-filter').evaluate(el => {
        const rect = el.getBoundingClientRect();
        const body = el.closest('.bp-legend-body').getBoundingClientRect();
        const title = el.closest('.bp-legend-symbols').querySelector('.bp-legend-key-title').getBoundingClientRect();
        return { above: rect.top - body.top, below: title.top - rect.bottom };
      });
      expect(filterSpacing.above).toBeLessThanOrEqual(5);
      expect(filterSpacing.below).toBeLessThanOrEqual(4);
      const firstType = page.locator('.bp-types input').first();
      await firstType.uncheck();
      const reset = page.getByRole('button', { name: 'Reset filters' });
      expect((await reset.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await reset.click();
      await expect(firstType).toBeChecked();
    });
  }
});

test.describe('short landscape touch layout', () => {
  test.use({ hasTouch: true });

  test('keeps filters usable and the scroll cue accurate', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/index.html?legend=open');
    const body = page.locator('.bp-legend-body');
    const cue = page.locator('.bp-scroll-hint');
    const covered = page.getByRole('checkbox', { name: 'Covered or indoor only' });
    const firstType = page.locator('.bp-types input').first();
    await expect(firstType).toBeChecked();
    expect((await page.locator('.bp-filter').boundingBox()).height).toBe(36);
    expect((await page.locator('.bp-types label').first().boundingBox()).height).toBeGreaterThanOrEqual(44);
    await firstType.uncheck();
    await covered.check();
    const reset = page.getByRole('button', { name: 'Reset filters' });
    expect((await reset.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await reset.click();
    await expect(firstType).toBeChecked();
    await expect(covered).not.toBeChecked();
    await expect(cue).toBeVisible();
    await body.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect(cue).toBeHidden();
    await body.evaluate(el => { el.scrollTop = 0; });
    await expect(cue).toBeVisible();
  });
});

test('keeps the standard legend layout at 1920x1080', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/index.html?legend=open');
  await expect(page.locator('.bp-types li')).not.toHaveCount(0);
  const symbols = await page.locator('.bp-legend-symbols').boundingBox();
  const types = await page.locator('.bp-legend-types').boundingBox();
  expect(types.y).toBeGreaterThanOrEqual(symbols.y + symbols.height);
  const panel = await page.locator('.bp-legend').boundingBox();
  const layers = await page.locator('.leaflet-control-layers-toggle').boundingBox();
  expect(panel.y + panel.height).toBeLessThanOrEqual(layers.y);
});

test('shows a scroll cue only while more legend content is below', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/index.html?legend=open');
  await expect(page.locator('.bp-types li')).not.toHaveCount(0);
  const body = page.locator('.bp-legend-body');
  const cue = page.locator('.bp-scroll-hint');
  await expect(cue).toBeVisible();
  await expect.poll(() => page.locator('.bp-types li:first-child').evaluate(el => {
    const row = el.getBoundingClientRect();
    const panel = el.closest('.bp-legend-body').getBoundingClientRect();
    return row.top >= panel.top && row.bottom <= panel.bottom;
  })).toBe(true);
  const box = await body.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 2000);
  await expect.poll(() => body.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await expect(cue).toBeHidden();
  await expect(page.getByRole('link', { name: 'About & corrections' })).toBeVisible();
  await body.evaluate(el => { el.scrollTop = 0; });
  await expect(cue).toBeVisible();

  await page.locator('.bp-legend-toggle').click();
  await expect(cue).toBeHidden();
  await page.setViewportSize({ width: 1600, height: 1600 });
  await page.locator('.bp-legend-toggle').click();
  await expect(cue).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(cue).toBeVisible();
});

test('removes the heading in embed mode', async ({ page }) => {
  await page.goto('/index.html?embed=1&legend=closed');

  await expect(page.locator('h1')).toHaveCount(0);
  await expect(page.locator('#bp-title a')).toHaveText(/Guelph bike parking/);
  await page.locator('.bp-legend-toggle').click();
  await page.getByRole('link', { name: 'About & corrections' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Embed this map' })).toHaveCount(0);
});

test('adds the beta badge on the beta host', async ({ page }) => {
  // Fulfill locally so every engine keeps the beta hostname in location.
  await page.route('http://beta.guelph.bike:4173/**', async route => {
    const response = await route.fetch({
      url: route.request().url().replace('http://beta.guelph.bike:4173', 'http://127.0.0.1:4173')
    });
    await route.fulfill({ response });
  });
  await page.goto('http://beta.guelph.bike:4173/index.html?legend=closed');

  await expect(page.locator('#bp-title > .bp-beta')).toHaveText('Beta');
});

for (const hasHeading of [true, false]) {
  for (const embed of [false, true]) {
    test(`loads old HTML ${hasHeading ? 'with' : 'without'} a heading in ${embed ? 'embed' : 'standalone'} mode`, async ({ page }) => {
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/index.html?*', async route => {
        if (!route.request().isNavigationRequest()) return route.continue();
        const response = await route.fetch();
        const html = (await response.text()).replace(
          /  <div class="leaflet-top leaflet-left bp-title-position">[\s\S]*?(?=  <div id="map")/,
          hasHeading ? '  <h1>Guelph Bike Parking</h1>\n' : ''
        );
        expect(html).not.toContain('id="bp-title"');
        await route.fulfill({ response, body: html });
      });
      await page.goto(`/index.html?legend=closed${embed ? '&embed=1' : ''}`);

      await expect(page.locator('.bp-marker, .bp-cluster').first()).toBeVisible();
      await expect(page.getByRole('combobox', { name: 'Search address or place' })).toBeVisible();
      expect(await page.locator('.bp-search').evaluate(el => el.closest('#map'))).toBeNull();
      await expect(page.locator('h1')).toHaveCount(embed ? 0 : 1);
      if (embed) {
        await expect(page.locator('#bp-title a')).toHaveText(/Guelph bike parking/);
      } else {
        await expect(page.locator('#bp-title h1')).toHaveText('Guelph Bike Parking');
        expect(await page.locator('h1').evaluate(el => el.closest('#map'))).toBeNull();
        await page.getByRole('button', { name: 'About this map', exact: true }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
      }
      expect(errors).toEqual([]);
    });
  }
}
