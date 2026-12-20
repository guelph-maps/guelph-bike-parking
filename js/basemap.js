// The bike base map: our own vector tiles of Guelph (scripts/build-tiles.mjs),
// drawn by MapLibre underneath Leaflet. The whole tile file is kept on the
// device, so the map works with no signal. Until it's saved, tiles stream from
// the site in small pieces (HTTP range requests).
//
// tiles/tiles.json names the current file: { "url", "bytes", "date" }. A new
// build gets a new file name, downloaded in the background (see shouldUpdate)
// and used from the next visit on, so one session never mixes two versions.
(function () {
  'use strict';

  var INFO_URL = '/tiles/tiles.json';
  var CACHE = 'basemap-v1';
  var KEY = 'guelph'; // what the style's pmtiles:// URL points at
  var STALE_DAYS = 30;

  // A phone with an older saved map: download the new one now? A fresh file
  // is built every week, so "newer" alone would cost every phone about 3.0 MB a week.
  // Update once the saved copy's OpenStreetMap data is a month behind, or
  // sooner where the browser says it's on Wi-Fi. Only Chrome on Android
  // says; iPhones get the age rule. Save-Data turns autoSave off altogether.
  function shouldUpdate(saved, info) {
    var c = navigator.connection;
    if (c && (c.type === 'wifi' || c.type === 'ethernet')) return true;
    var behind = (Date.parse(info.date) - Date.parse(saved.date)) / 864e5;
    if (!(behind >= 0)) return true; // the site went back, or a date is missing
    return behind >= STALE_DAYS;
  }

  var listeners = [];
  var state = { status: 'checking', saved: null, info: null, progress: 0, error: null };

  function set(patch) {
    for (var k in patch) state[k] = patch[k];
    listeners.forEach(function (fn) { fn(state); });
  }

  function timeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise(function (_, reject) {
        setTimeout(function () { reject(new Error('timed out')); }, ms);
      })
    ]);
  }

  // { url, bytes, date, blob } for the copy on this device, or null.
  async function savedCopy() {
    if (!window.caches) return null;
    try {
      var cache = await caches.open(CACHE);
      var keys = await cache.keys();
      if (!keys.length) return null;
      var res = await cache.match(keys[0]);
      if (!res) return null;
      var blob = await res.blob();
      return { url: keys[0].url, bytes: blob.size, date: res.headers.get('X-Map-Date'), blob: blob };
    } catch (err) {
      return null;
    }
  }

  async function fetchInfo() {
    var r = await timeout(fetch(INFO_URL, { cache: 'no-cache' }), 8000);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    var info = await r.json();
    info.url = new URL(info.url, new URL(INFO_URL, location.origin)).href;
    return info;
  }

  // Range requests straight from the site, never through the browser's HTTP
  // cache. GitHub Pages gzips .pmtiles; once the whole file is in that cache
  // gzipped, phones answer a range with a slice of the gzip stream, which
  // can't be decoded, so the bike map stays blank until the file is saved.
  // pmtiles already does this for Chrome on Windows; this extends it to all.
  function streamingSource(url) {
    var source = new pmtiles.FetchSource(url);
    source.chromeWindowsNoCache = true; // read by getBytes: fetch with cache 'no-store'
    return source;
  }

  // A pmtiles Source that waits until we know where the tiles come from.
  var resolveSource, rejectSource;
  var inner = new Promise(function (res, rej) {
    resolveSource = res;
    rejectSource = rej;
  });
  inner.catch(function () {});
  // Set once the file this page is streaming has been saved: the same bytes,
  // so later tiles can come from the device if the signal drops mid-ride.
  var savedSource = null;
  var streamingUrl = null;
  var lazySource = {
    getKey: function () { return KEY; },
    getBytes: function (offset, length, signal, etag) {
      return inner.then(function (s) { return (savedSource || s).getBytes(offset, length, signal, etag); });
    }
  };

  var protocol = new pmtiles.Protocol();
  // The bike map draws names in a second MapLibre map, so both ask for the
  // same tiles at once. Fetch each tile once, aborting only when every map
  // has, and give each map its own copy since MapLibre may transfer it.
  var sharedTiles = new Map();
  maplibregl.addProtocol('pmtiles', function (params, abortController) {
    if (params.type === 'json') return protocol.tile(params, abortController);
    var key = params.url;
    var tile = sharedTiles.get(key);
    if (!tile) {
      var controller = new AbortController();
      tile = { users: 0, controller: controller, response: protocol.tile(params, controller) };
      sharedTiles.set(key, tile);
      if (sharedTiles.size > 32) sharedTiles.delete(sharedTiles.keys().next().value);
      tile.response.catch(function () {
        if (sharedTiles.get(key) === tile) sharedTiles.delete(key);
      });
    }
    var shared = tile;
    shared.users++;
    abortController.signal.addEventListener('abort', function () {
      if (--shared.users) return;
      shared.controller.abort();
      if (sharedTiles.get(key) === shared) sharedTiles.delete(key);
    });
    return shared.response.then(function (response) {
      return response.data ? Object.assign({}, response, { data: response.data.slice() }) : response;
    });
  });
  protocol.add(new pmtiles.PMTiles(lazySource));

  var started = false;
  async function start(opts) {
    if (started) return;
    started = true;
    try {
      var saved = opts.streamOnly ? null : await savedCopy();
      if (saved) {
        resolveSource(new pmtiles.FileSource(new File([saved.blob], saved.url)));
        set({ status: 'saved', saved: { url: saved.url, bytes: saved.bytes, date: saved.date } });
      }
      var info = await fetchInfo();
      if (!saved) {
        streamingUrl = info.url;
        resolveSource(streamingSource(info.url));
      }
      var current = saved && saved.url === info.url;
      set({ info: info, status: current ? 'saved' : saved ? 'outdated' : 'online' });
      if (!current && opts.autoSave && (!saved || shouldUpdate(saved, info))) {
        await opts.saveAfter;
        // Skip if, while we waited, the copy was saved or removed by hand.
        var savedByHand = state.saved && state.saved.url === info.url;
        if (!savedByHand && !removedByHand) await save();
      }
    } catch (err) {
      if (state.saved) return;
      rejectSource(err);
      set({ status: 'unavailable', error: err.message });
    }
  }

  // Download the whole file into the cache, with progress, then drop old copies.
  var saving = null;
  async function save() {
    if (saving || !state.info || !window.caches) return saving;
    var info = state.info;
    set({ status: 'downloading', progress: 0, error: null });
    // 'no-store': the copy goes into our own cache below, and a gzipped copy
    // left in the browser's HTTP cache breaks the range requests (see streamingSource).
    saving = (async function () {
      try {
        var res = await fetch(info.url, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var total = +res.headers.get('Content-Length') || info.bytes || 0;
        if (!res.body || !total) {
          var blob = await res.blob();
          if (info.bytes && blob.size !== info.bytes) throw new Error('incomplete download');
          var cache = await caches.open(CACHE);
          await cache.put(info.url, new Response(blob, {
            headers: { 'Content-Type': 'application/octet-stream', 'X-Map-Date': info.date || '' }
          }));
          var keys = await cache.keys();
          await Promise.all(keys.filter(function (k) { return k.url !== info.url; }).map(function (k) { return cache.delete(k); }));
          if (info.url === streamingUrl) savedSource = new pmtiles.FileSource(new File([blob], info.url));
          set({ status: 'saved', saved: { url: info.url, bytes: blob.size, date: info.date } });
          return;
        }
        var reader = res.body.getReader();
        var chunks = [], got = 0;
        while (true) {
          var r = await reader.read();
          if (r.done) break;
          chunks.push(r.value);
          got += r.value.length;
          set({ progress: Math.min(1, got / total) });
        }
        var blob = new Blob(chunks);
        if (info.bytes && blob.size !== info.bytes) throw new Error('incomplete download');
        var cache = await caches.open(CACHE);
        await cache.put(info.url, new Response(blob, {
          headers: { 'Content-Type': 'application/octet-stream', 'X-Map-Date': info.date || '' }
        }));
        var keys = await cache.keys();
        await Promise.all(keys.filter(function (k) { return k.url !== info.url; }).map(function (k) { return cache.delete(k); }));
        if (info.url === streamingUrl) savedSource = new pmtiles.FileSource(new File([blob], info.url));
        set({ status: 'saved', saved: { url: info.url, bytes: blob.size, date: info.date } });
      } catch (err) {
        set({ status: state.saved ? 'outdated' : 'online', error: err.message });
      } finally {
        saving = null;
      }
    })();
    return saving;
  }

  var removedByHand = false;
  async function remove() {
    removedByHand = true;
    if (!window.caches) return;
    await caches.delete(CACHE);
    set({ status: state.info ? 'online' : 'unavailable', saved: null });
  }

  window.BikeBasemap = {
    url: 'pmtiles://' + KEY,
    start: start, // { autoSave, saveAfter, streamOnly }
    save: save,
    remove: remove,
    state: function () { return state; },
    onChange: function (fn) { listeners.push(fn); fn(state); },
    ready: inner
  };
})();
