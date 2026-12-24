const { test, expect } = require('@playwright/test');
const { validateStyleMin } = require('@maplibre/maplibre-gl-style-spec');

// The pages pass validateStyle: false to MapLibre, so check here every style they build.
test.describe('MapLibre styles', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'The styles are the same in every browser');
  test.use({ serviceWorkers: 'block' });

  for (const [path, panes] of [['/parking/?legend=closed', ['tilePane']], ['/map/?legend=closed', ['bikeBasemap', 'bikeLabels']]]) {
    test(`${path} builds valid styles`, async ({ page }) => {
      await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({ status: 204 }));
      await page.route('**/vendor/maplibre-gl-leaflet/leaflet-maplibre-gl.js', async route => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()) +
          '\nconst makeGl = L.maplibreGL; window.testStyles = {};' +
          '\nL.maplibreGL = options => { window.testStyles[options.pane || "tilePane"] = { validateStyle: options.validateStyle, style: JSON.parse(JSON.stringify(options.style)) }; return makeGl(options); };' });
      });
      await page.goto(path);
      await expect.poll(() => page.evaluate(() => Object.keys(window.testStyles || {}).sort())).toEqual([...panes].sort());

      for (const pane of panes) {
        const { validateStyle, style } = await page.evaluate(pane => window.testStyles[pane], pane);
        expect(validateStyle, pane).toBe(false);
        expect(style.layers.length, pane).toBeGreaterThan(0);
        expect(validateStyleMin(style).map(error => error.message), pane).toEqual([]);
      }
    });
  }
});
