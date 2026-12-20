const { test, expect } = require('@playwright/test');

// WebKit doesn't route requests from a page the service worker controls.
test.use({ serviceWorkers: 'block' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.archiveFetchModes = [];
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.endsWith('/archive.pmtiles')) {
        window.archiveFetchModes.push(init && init.cache);
      }
      return fetch(input, init);
    };
  });

  await page.route('**/tiles/tiles.json', route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({
      url: '/archive.pmtiles',
      bytes: 7,
      date: '2026-11-11'
    })
  }));
  await page.goto('/tests/fixtures/basemap-cache.html');
});

test('streams PMTiles ranges with no-store', async ({ page }) => {
  await page.route('**/archive.pmtiles', route => route.fulfill({
    status: 206,
    headers: {
      'Content-Range': 'bytes 0-3/7',
      'Content-Length': '4'
    },
    body: Buffer.from([1, 2, 3, 4])
  }));

  const bytes = await page.evaluate(async () => {
    await window.BikeBasemap.start({ autoSave: false });
    const source = await window.BikeBasemap.ready;
    const response = await source.getBytes(0, 4);
    return Array.from(new Uint8Array(response.data));
  });

  expect(bytes).toEqual([1, 2, 3, 4]);
  expect(await page.evaluate(() => window.archiveFetchModes)).toEqual(['no-store']);
});

test('downloads the offline copy with no-store', async ({ page }) => {
  await page.route('**/archive.pmtiles', route => route.fulfill({
    contentType: 'application/octet-stream',
    body: 'archive'
  }));

  const state = await page.evaluate(async () => {
    await window.BikeBasemap.start({ autoSave: true });
    const cache = await caches.open('basemap-v1');
    return {
      status: window.BikeBasemap.state().status,
      cachedCopies: (await cache.keys()).length
    };
  });

  expect(state).toEqual({ status: 'saved', cachedCopies: 1 });
  expect(await page.evaluate(() => window.archiveFetchModes)).toEqual(['no-store']);
});

test('waits for saveAfter before downloading the offline copy', async ({ page }) => {
  await page.route('**/archive.pmtiles', route => route.fulfill({
    contentType: 'application/octet-stream',
    body: 'archive'
  }));

  await page.evaluate(() => {
    window.allowSave = null;
    window.started = window.BikeBasemap.start({
      autoSave: true,
      saveAfter: new Promise(resolve => { window.allowSave = resolve; })
    });
  });
  await expect.poll(() => page.evaluate(() => window.BikeBasemap.state().status)).toBe('online');
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.archiveFetchModes)).toEqual([]);

  await page.evaluate(async () => {
    window.allowSave();
    await window.started;
  });
  expect(await page.evaluate(() => window.BikeBasemap.state().status)).toBe('saved');
  expect(await page.evaluate(() => window.archiveFetchModes)).toEqual(['no-store']);
});

test('skips the delayed save once the copy is saved or removed by hand', async ({ page }) => {
  await page.route('**/archive.pmtiles', route => route.fulfill({
    contentType: 'application/octet-stream',
    body: 'archive'
  }));

  const result = await page.evaluate(async () => {
    const waitFor = status => new Promise(resolve => {
      const check = () => window.BikeBasemap.state().status === status ? resolve() : setTimeout(check, 20);
      check();
    });
    let allowSave;
    const started = window.BikeBasemap.start({
      autoSave: true,
      saveAfter: new Promise(resolve => { allowSave = resolve; })
    });
    await waitFor('online');
    await window.BikeBasemap.save();
    await window.BikeBasemap.remove();
    allowSave();
    await started;
    return {
      status: window.BikeBasemap.state().status,
      savedCopies: (await (await caches.open('basemap-v1')).keys()).length
    };
  });

  expect(result).toEqual({ status: 'online', savedCopies: 0 });
  expect(await page.evaluate(() => window.archiveFetchModes)).toEqual(['no-store']);
});

// A valid PMTiles archive with no tiles: enough for the map to finish its view.
function emptyArchive() {
  const root = Buffer.from([0]);
  const metadata = Buffer.from('{}');
  const header = Buffer.alloc(127);
  header.write('PMTiles');
  header[7] = 3;
  const dataOffset = header.length + root.length + metadata.length;
  [127, root.length, 127 + root.length, metadata.length, dataOffset, 0, dataOffset, 0, 0, 0, 0]
    .forEach((value, i) => header.writeBigUInt64LE(BigInt(value), 8 + i * 8));
  header[96] = 1; // clustered
  header[97] = 1; // no internal compression
  header[98] = 1; // no tile compression
  header[99] = 1; // vector tiles
  header[101] = 14; // max zoom
  [-1800000000, -850000000, 1800000000, 850000000].forEach((v, i) => header.writeInt32LE(v, 102 + i * 4));
  return Buffer.concat([header, root, metadata]);
}

test('the map saves the offline copy only after its first view has loaded', async ({ page }) => {
  const archive = emptyArchive();
  const heldRanges = [];
  let holdRanges = true;
  let fullDownloads = 0;
  const range = route => route.fulfill({
    status: 206,
    headers: { 'Content-Range': `bytes 0-${archive.length - 1}/${archive.length}` },
    body: archive
  });
  await page.route('**/tiles/tiles.json', route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ url: '/archive.pmtiles', bytes: archive.length, date: '2026-11-11' })
  }));
  await page.route('**/archive.pmtiles', route => {
    if (route.request().headers().range) return holdRanges ? heldRanges.push(route) : range(route);
    fullDownloads++;
    return route.fulfill({ contentType: 'application/octet-stream', body: archive });
  });

  await page.goto('/?legend=closed');
  await expect.poll(() => heldRanges.length).toBeGreaterThan(0);
  await page.waitForTimeout(1500);
  expect(fullDownloads).toBe(0);

  holdRanges = false;
  for (const route of heldRanges.splice(0)) await range(route);
  await expect.poll(() => page.evaluate(() => window.BikeBasemap.state().status), { timeout: 10000 }).toBe('saved');
  expect(fullDownloads).toBe(1);
});

test('replaces an outdated offline copy', async ({ page }) => {
  await page.route('**/archive.pmtiles', route => route.fulfill({
    contentType: 'application/octet-stream',
    body: 'archive'
  }));

  const state = await page.evaluate(async () => {
    const cache = await caches.open('basemap-v1');
    await cache.put('/old.pmtiles', new Response('old'));
    await window.BikeBasemap.start({ autoSave: true });
    return {
      status: window.BikeBasemap.state().status,
      savedCopies: (await cache.keys()).map(k => new URL(k.url).pathname)
    };
  });

  expect(state).toEqual({ status: 'saved', savedCopies: ['/archive.pmtiles'] });
  expect(await page.evaluate(() => window.archiveFetchModes)).toEqual(['no-store']);
});

// tiles.json above says 2026-11-11. A new file is built every week, so a saved
// copy is only replaced by itself once it's 30 days behind, or on Wi-Fi.
async function startWithSavedCopy(page, savedDate, connection) {
  await page.route('**/archive.pmtiles', route => route.fulfill({
    contentType: 'application/octet-stream',
    body: 'archive'
  }));
  return page.evaluate(async ([savedDate, connection]) => {
    if (connection) Object.defineProperty(navigator, 'connection', { value: connection, configurable: true });
    const cache = await caches.open('basemap-v1');
    await cache.put('/old.pmtiles', new Response('old', { headers: { 'X-Map-Date': savedDate } }));
    await window.BikeBasemap.start({ autoSave: true });
    return {
      status: window.BikeBasemap.state().status,
      savedCopies: (await cache.keys()).map(k => new URL(k.url).pathname)
    };
  }, [savedDate, connection]);
}

test('keeps a saved copy that is less than a month behind', async ({ page }) => {
  const state = await startWithSavedCopy(page, '2026-11-04');
  expect(state).toEqual({ status: 'outdated', savedCopies: ['/old.pmtiles'] });
  expect(await page.evaluate(() => window.archiveFetchModes)).toEqual([]);
});

test('replaces a saved copy that is a month behind', async ({ page }) => {
  const state = await startWithSavedCopy(page, '2026-10-11');
  expect(state).toEqual({ status: 'saved', savedCopies: ['/archive.pmtiles'] });
});

test('replaces a saved copy that is newer than the site', async ({ page }) => {
  const state = await startWithSavedCopy(page, '2026-11-18');
  expect(state).toEqual({ status: 'saved', savedCopies: ['/archive.pmtiles'] });
});

test('replaces a recent saved copy on Wi-Fi', async ({ page }) => {
  const state = await startWithSavedCopy(page, '2026-11-04', { type: 'wifi' });
  expect(state).toEqual({ status: 'saved', savedCopies: ['/archive.pmtiles'] });
});
