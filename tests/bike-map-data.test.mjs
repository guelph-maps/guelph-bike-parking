import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { rename as renameFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL, fileURLToPath } from 'node:url';

import { cityBoundary } from '../scripts/bike-map/clipping.mjs';
import { publishFiles } from '../scripts/bike-map/publish.mjs';
import { buildBikeMap, LAYERS } from '../scripts/bike-map/transform.mjs';

const rectangle = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
const boundary = { type: 'Polygon', coordinates: [rectangle(0, 0, 10, 10)] };
const line = [[1, 2], [8, 2]];
const way = (id, tags, points = line) => ({
  type: 'way', id, tags, geometry: points.map(([lon, lat]) => ({ lon, lat })),
});
const route = (id, ids, tags = {}) => ({
  type: 'relation', id,
  tags: { type: 'route', route: 'bicycle', network: 'lcn', ...tags },
  members: ids.map((ref) => ({ type: 'way', ref })),
});
const node = (id, amenity, tags = {}) => ({ type: 'node', id, tags: { amenity, ...tags }, lon: 1, lat: 1 });
const response = (...elements) => ({
  osm3s: { timestamp_osm_base: '2026-12-19T06:01:00Z' },
  elements: [
    way(1, { highway: 'footway', bicycle: 'yes', lcn: 'yes', surface: 'asphalt' }),
    node(1, 'bicycle_repair_station'), node(2, 'drinking_water'), node(3, 'toilets'),
    ...elements,
  ],
});
const byWay = (layer, id) => layer.features.filter((f) => f.properties.osm === `way/${id}`);

test('clips road direction through disjoint city parts, holes, and edges', () => {
  const city = cityBoundary({
    type: 'MultiPolygon',
    coordinates: [[rectangle(0, 0, 7, 7), rectangle(2, 2, 5, 5)], [rectangle(8, 0, 9, 1)]],
  });
  assert.deepEqual(city.clipLine([[10, 0.5], [-1, 0.5]]).coordinates,
    [[[9, 0.5], [8, 0.5]], [[7, 0.5], [0, 0.5]]]);
  assert.deepEqual(city.clipLine([[-1, 3], [10, 3]]).coordinates,
    [[[0, 3], [2, 3]], [[5, 3], [7, 3]]]);
  assert.deepEqual(city.clipLine([[-1, 7], [8, 7]]).coordinates, [[0, 7], [7, 7]]);
  assert.equal(city.clipLine([[-1, 6], [0, 7], [-1, 8]]), null);
  assert.equal(city.contains([3, 3]), false);
  assert.throws(() => cityBoundary({ type: 'Polygon', coordinates: [[]] }), /boundary polygon/);
});

test('resolves road facility, separation, and direction independently per side', () => {
  const { layers } = buildBikeMap(response(
    way(2, { cycleway: 'track', 'cycleway:both': 'lane', 'cycleway:left': 'separate',
      'cycleway:both:separation': 'kerb;flex_post', 'oneway:bicycle': 'no', 'cycleway:right:oneway': '-1' }),
    way(3, { cycleway: 'lane', 'cycleway:separation': 'kerb', 'cycleway:left:separation': 'jersey_barrier' }),
    way(4, { 'cycleway:both': 'lane', 'cycleway:buffer': 'left', 'cycleway:right:buffer': '1.5',
      'cycleway:left:separation': 'flex_post' }),
    way(5, { cycleway: 'lane', oneway: '-1' }),
    way(6, { cycleway: 'separate' }),
    way(7, { cycleway: 'lane', 'cycleway:buffer': 'yes', 'cycleway:both:buffer': '0.6 m',
      'cycleway:left:buffer': 'no', 'cycleway:right:buffer': 'both' }),
  ), boundary);
  const infra = layers['bike-infrastructure'];
  assert.deepEqual(byWay(infra, 2).map(({ properties: p }) => [p.side, p.category, p.oneway, p.bicycleOneway]),
    [['right', 'bike-path', '-1', 'no']]);
  assert.deepEqual(byWay(infra, 3).map(({ properties: p }) => [p.side, p.category]),
    [['left', 'painted-lane'], ['right', 'bike-path']]);
  assert.deepEqual(byWay(infra, 4).map(({ properties: p }) => p.category), ['painted-lane', 'painted-lane']);
  assert.deepEqual(byWay(infra, 4).map(({ properties: p }) => p.buffer), [undefined, '1.5']);
  assert.deepEqual(byWay(infra, 5).map(({ properties: p }) => p.side), ['left']);
  assert.deepEqual(byWay(infra, 6), []);
  assert.deepEqual(byWay(infra, 7).map(({ properties: p }) => [p.side, p.buffer, p.category]),
    [['left', 'no', 'painted-lane'], ['right', '0.6 m', 'painted-lane']]);
});

test('normalizes legacy facilities without assuming a side and reports even suppressed tags', () => {
  const { layers, legacy } = buildBikeMap(response(
    way(2, { cycleway: 'opposite_lane', oneway: 'yes' }),
    way(3, { cycleway: 'opposite_track', oneway: '-1' }),
    way(4, { 'cycleway:right': 'opposite_lane', cycleway: 'track', 'cycleway:both': 'track' }),
    way(5, { 'cycleway:left': 'opposite_track', 'cycleway:right': 'opposite_share_busway', cycleway: 'lane' }),
    way(6, { cycleway: 'opposite_lane', 'cycleway:right': 'no' }),
    way(7, { cycleway: 'opposite' }),
    way(8, { cycleway: 'opposite_share_busway' }),
    way(9, { cycleway: 'opposite_track', bicycle: 'no' }),
  ), boundary);
  const infra = layers['bike-infrastructure'];
  const sides = (id) => byWay(infra, id).map(({ properties: p }) => [p.side, p.facility, p.oneway]);
  assert.deepEqual(sides(2), [['centre', 'lane', '-1']]);
  assert.deepEqual(sides(3), [['centre', 'track', 'yes']]);
  assert.deepEqual(sides(4), [['left', 'track', undefined], ['right', 'lane', undefined]]);
  assert.deepEqual(sides(5), [['left', 'track', undefined]]);
  for (const id of [6, 7, 8, 9]) assert.deepEqual(sides(id), []);
  assert.deepEqual(legacy.map((entry) => entry.id), [2, 3, 4, 5, 6, 7, 8, 9]);
  assert.doesNotMatch(JSON.stringify(layers), /opposite/);
});

test('keeps eligible connections and paths once, and classifies route members from their own tags', () => {
  const data = response(
    way(358946147, { highway: 'cycleway', surface: 'concrete:plates' }),
    way(89385575, { highway: 'path', bicycle: 'no' }),
    way(858762041, { highway: 'cycleway', surface: 'mystery' }),
    way(3, { highway: 'path', access: 'private', bicycle: 'yes', surface: 'fine_gravel' }, [[-1, 3], [11, 3]]),
    way(4, { highway: 'path', access: 'no', surface: 'asphalt' }),
    way(5, { highway: 'residential', 'cycleway:both': 'shared_lane', lcn: 'yes' }),
    way(6, { highway: 'footway', bicycle: 'yes' }),
    way(7, { highway: 'residential', lcn: 'yes', signed: 'no' }),
    way(8, { highway: 'residential' }),
    way(13, { highway: 'cycleway', lcn: 'yes' }),
    way(14, { highway: 'residential', 'cycleway:right': 'track' }),
    route(10, [3, 4, 5, 6, 6, 13, 14], { name: 'Route A', ref: 'A', surface: 'asphalt' }),
    route(11, [6], { route: 'mtb', name: 'Route B' }),
    route(12, [8], { signed: 'no' }),
  );
  const { layers, unknownSurfaces } = buildBikeMap(data, boundary);
  const infra = layers['bike-infrastructure'], signed = layers['bike-signed-routes'];
  const typeOf = (id) => byWay(infra, id).map(({ properties: p }) => [p.category, p.surface]);
  assert.deepEqual(typeOf(358946147), [['connection', 'paved']]);
  assert.deepEqual(typeOf(858762041), [['trail', 'unpaved']]);
  assert.deepEqual(typeOf(3), [['trail', 'unpaved']]);
  assert.deepEqual(byWay(infra, 3)[0].geometry.coordinates, [[0, 3], [10, 3]]);
  for (const id of [4, 5, 89385575]) assert.deepEqual(typeOf(id), []);
  assert.deepEqual(typeOf(6), [['trail', 'unpaved']]);
  assert.deepEqual(unknownSurfaces, [{ id: 6 }, { id: 858762041, surface: 'mystery' }]);
  assert.equal(byWay(signed, 5).length, 1);
  assert.deepEqual(byWay(signed, 6).map((f) => f.properties.routes), [[
    { osm: 'relation/10', network: 'lcn', name: 'Route A', ref: 'A' },
    { osm: 'relation/11', network: 'lcn', name: 'Route B' },
  ]]);
  for (const id of [4, 7, 8, 13, 14]) assert.deepEqual(byWay(signed, id), []);
  assert.deepEqual([13, 14].map((id) => typeOf(id)), [[['bike-path', 'unknown']], [['bike-path', 'unknown']]]);
  assert.deepEqual(buildBikeMap({ ...data, elements: [...data.elements].reverse() }, boundary).layers, layers);
});

test('publishes public amenities from nodes and centres with fee and hours, filtering access', () => {
  const { layers } = buildBikeMap(response(
    node(4, 'drinking_water', { indoor: 'yes' }),
    node(5, 'drinking_water', { drinking_water: 'no' }),
    node(6, 'bicycle_repair_station', { access: 'private' }),
    node(7, 'toilets', { access: 'permit' }),
    node(8, 'toilets', { 'toilets:access': 'customers' }),
    { ...node(9, 'toilets'), lon: 11 },
    { type: 'way', id: 20, tags: { amenity: 'toilets', fee: 'yes', opening_hours: 'Mo-Fr 09:00-17:00' },
      center: { lon: 2, lat: 3 } },
    { type: 'relation', id: 30, tags: { amenity: 'drinking_water' }, center: { lon: 3, lat: 4 } },
  ), boundary);
  const { metadata, features } = layers['bike-amenities'];
  assert.deepEqual(features.map((f) => f.id), ['node/1', 'node/2', 'node/3', 'relation/30', 'way/20']);
  assert.deepEqual(features.at(-1), {
    type: 'Feature', id: 'way/20', geometry: { type: 'Point', coordinates: [2, 3] },
    properties: { osm: 'way/20', amenity: 'toilets', fee: 'yes', opening_hours: 'Mo-Fr 09:00-17:00' },
  });
  assert.deepEqual(metadata, { source: 'OpenStreetMap contributors', license: 'ODbL-1.0', osm_base: '2026-12-19T06:01:00Z' });
});

test('rejects partial responses, invalid geometry, and empty layers instead of returning a replacement', () => {
  assert.throws(() => buildBikeMap({ ...response(), remark: 'runtime error' }, boundary), /incomplete/);
  assert.throws(() => buildBikeMap({ ...response(), elements: [] }, boundary), /empty/);
  assert.throws(() => buildBikeMap(response(way(2, { cycleway: 'lane' }, [[1, 2], [1, null]])), boundary), /Invalid geometry for way\/2/);
  const missingRepair = response();
  missingRepair.elements.splice(1, 1);
  assert.throws(() => buildBikeMap(missingRepair, boundary), /No bicycle_repair_station/);
});

test('restores every previous output if publishing a later file fails', async (t) => {
  const dir = temporaryDirectory(t);
  const files = ['infrastructure.geojson', 'routes.geojson', 'amenities.geojson', 'legacy.json'].map((name, index) => ({
    path: join(dir, name),
    text: `new ${index}`,
  }));
  for (const [index, file] of files.entries()) writeFileSync(file.path, `old ${index}`);

  let failed = false;
  await assert.rejects(publishFiles(files, async (source, target) => {
    if (!failed && source.endsWith('3-legacy.json') && target === files[3].path) {
      failed = true;
      throw new Error('forced publish failure');
    }
    return renameFile(source, target);
  }), /previous outputs were restored: forced publish failure/);

  assert.equal(failed, true);
  for (const [index, file] of files.entries()) assert.equal(readFileSync(file.path, 'utf8'), `old ${index}`);
});

test('removes partial outputs if publishing fails before a previous snapshot exists', async (t) => {
  const dir = temporaryDirectory(t);
  const files = ['infrastructure.geojson', 'routes.geojson', 'amenities.geojson', 'legacy.json'].map((name, index) => ({
    path: join(dir, name),
    text: `new ${index}`,
  }));

  await assert.rejects(publishFiles(files, async (source, target) => {
    if (source.endsWith('3-legacy.json') && target === files[3].path) {
      throw new Error('forced publish failure');
    }
    return renameFile(source, target);
  }), /previous outputs were restored: forced publish failure/);

  assert.deepEqual(files.map((file) => existsSync(file.path)), [false, false, false, false]);
  assert.deepEqual(readdirSync(dir), []);
});

test('keeps backups when rollback cannot restore a previous output', async (t) => {
  const dir = temporaryDirectory(t);
  const files = ['infrastructure.geojson', 'routes.geojson', 'amenities.geojson', 'legacy.json'].map((name, index) => ({
    path: join(dir, name),
    text: `new ${index}`,
  }));
  for (const [index, file] of files.entries()) writeFileSync(file.path, `old ${index}`);

  let publishFailed = false;
  await assert.rejects(publishFiles(files, async (source, target) => {
    if (!publishFailed && source.endsWith('3-legacy.json') && target === files[3].path) {
      publishFailed = true;
      throw new Error('forced publish failure');
    }
    if (publishFailed && source.endsWith('0.backup') && target === files[0].path) {
      throw new Error('forced rollback failure');
    }
    return renameFile(source, target);
  }), /rollback was incomplete:.*Original files retained at:/);

  const stagingDirectory = readdirSync(dir).find((name) => name.startsWith('.bike-map-refresh-'));
  assert.ok(stagingDirectory);
  assert.equal(readFileSync(join(dir, stagingDirectory, '0.backup'), 'utf8'), 'old 0');
  for (const file of files.slice(1)) assert.equal(readFileSync(file.path, 'utf8'), `old ${files.indexOf(file)}`);
});

const script = (name) => fileURLToPath(new URL(`../scripts/${name}.mjs`, import.meta.url));

function temporaryDirectory(t) {
  const dir = mkdtempSync(join(tmpdir(), 'bike-map-test-'));
  t.after(() => rmSync(dir, { recursive: true }));
  return dir;
}

test('refresh CLI builds all overlays and leaves the existing files intact on empty or invalid input', (t) => {
  const dir = temporaryDirectory(t);
  const report = join(dir, 'legacy.json');
  const fixture = join(dir, 'fetch-stub.mjs');
  const payload = join(dir, 'payload.json');
  const parking = ['bike-parking.geojson', 'cycle-routes.geojson', 'guelph-boundary.geojson', 'FORMAT'];
  for (const file of parking) writeFileSync(join(dir, file), 'existing parking data');
  writeFileSync(fixture, `
    import assert from 'node:assert/strict';
    import { readFileSync } from 'node:fs';
    globalThis.fetch = async (url, opts) => {
      if (url.startsWith('https://nominatim.openstreetmap.org/lookup?')) {
        assert.equal(new URL(url).searchParams.get('osm_ids'), 'R7486148');
        return Response.json({ features: [
          { properties: { osm_type: 'relation', osm_id: 1 } },
          { properties: { osm_type: 'relation', osm_id: 7486148 }, geometry: ${JSON.stringify(boundary)} },
        ] });
      }
      const query = new URLSearchParams(opts.body).get('data');
      assert.match(query, /way\\["cycleway:right"~"\\^\\(lane\\|track\\|opposite/);
      assert.match(query, /way\\(r\\.routes\\)\\(0,0,10,10\\);/);
      assert.doesNotMatch(query, /bicycle_parking|geocodeArea|area\\["name"/);
      return Response.json(JSON.parse(readFileSync(${JSON.stringify(payload)}, 'utf8')));
    };
  `);
  const run = (data, reportPath = report) => {
    writeFileSync(payload, JSON.stringify(data));
    return spawnSync(process.execPath, ['--import', pathToFileURL(fixture).href,
      script('fetch-bike-map'), dir, reportPath], { encoding: 'utf8' });
  };
  const valid = response(way(2, { cycleway: 'opposite_lane' }));
  const first = run(valid);
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(JSON.parse(readFileSync(report, 'utf8')), {
    contraflow: [{ id: 2, tags: { cycleway: 'opposite_lane' } }],
    surfaces: [],
  });
  const originals = LAYERS.map((name) => readFileSync(join(dir, `${name}.geojson`), 'utf8'));
  for (const original of originals) {
    const collection = JSON.parse(original);
    assert.equal(original.trimEnd().split('\n').length, collection.features.length + 2);
  }
  for (const [payload, diagnostic] of [
    [response(way(5, { cycleway: 'lane' }, [[1, 2], [8, null]])), /Invalid geometry/],
    [{ ...valid, elements: valid.elements.filter((e) => e.tags.amenity !== 'toilets') }, /No toilets/],
  ]) {
    const failed = run(payload);
    assert.equal(failed.status, 1, failed.stderr);
    assert.match(failed.stderr, diagnostic);
    assert.deepEqual(LAYERS.map((name) => readFileSync(join(dir, `${name}.geojson`), 'utf8')), originals);
  }

  const blockedReportParent = join(dir, 'not-a-directory');
  writeFileSync(blockedReportParent, 'not a directory');
  const reportFailure = run(valid, join(blockedReportParent, 'legacy.json'));
  assert.equal(reportFailure.status, 1, reportFailure.stderr);
  assert.match(reportFailure.stderr, /EEXIST/);
  assert.deepEqual(LAYERS.map((name) => readFileSync(join(dir, `${name}.geojson`), 'utf8')), originals);

  const secondOverlay = join(dir, `${LAYERS[1]}.geojson`);
  rmSync(secondOverlay);
  mkdirSync(secondOverlay);
  const writeFailure = run(valid);
  assert.equal(writeFailure.status, 1, writeFailure.stderr);
  assert.match(writeFailure.stderr, /Refusing to replace non-file bike-map output/);
  assert.equal(readFileSync(join(dir, `${LAYERS[0]}.geojson`), 'utf8'), originals[0]);
  assert.equal(readFileSync(join(dir, `${LAYERS[2]}.geojson`), 'utf8'), originals[2]);
  assert.equal(existsSync(secondOverlay), true);

  for (const file of parking) assert.equal(readFileSync(join(dir, file), 'utf8'), 'existing parking data');
});

test('reports overlay-only changes in a PR and legacy tags even when the overlays did not change', (t) => {
  const dir = temporaryDirectory(t);
  const old = join(dir, 'old'), next = join(dir, 'next'), delta = join(dir, 'delta');
  const legacy = join(dir, 'legacy.json'), summary = join(dir, 'summary.md');
  mkdirSync(old);
  mkdirSync(next);
  const { layers } = buildBikeMap(response(), boundary);
  const overlay = layers['bike-infrastructure'];
  const writeLayer = (folder, layer) => writeFileSync(join(folder, 'bike-infrastructure.geojson'), JSON.stringify(layer));
  writeLayer(old, overlay);
  writeLayer(next, { ...overlay, metadata: { ...overlay.metadata, osm_base: '2026-12-20' } });
  writeFileSync(legacy, JSON.stringify({
    contraflow: [{
      id: 42, name: '[@someone](https://example.com) | <img>\nnext line',
      tags: { cycleway: 'opposite_lane', 'cycleway:right': 'opposite_track', 'cycleway:left': 'opposite_share_busway' },
    }],
    surfaces: [{ id: 7, name: 'Back Trail' }, { id: 8, surface: '`dirt`|<b>' }],
  }));
  const run = () => execFileSync(process.execPath, [script('delta-summary'), old, next, delta, legacy], {
    env: { ...process.env, GITHUB_STEP_SUMMARY: summary },
  });
  run();
  assert.equal(existsSync(join(delta, 'title.txt')), false);
  const markdown = readFileSync(summary, 'utf8');
  assert.match(markdown, /\[Way 42\]\(https:\/\/www\.openstreetmap\.org\/way\/42\)/);
  assert.match(markdown, /confirm the side.*`cycleway:left=lane`/);
  assert.match(markdown, /`cycleway:right=track`/);
  assert.match(markdown, /@\u200bsomeone/);
  assert.doesNotMatch(markdown, /@someone|<img>|^next line/m);
  assert.match(markdown, /### Trails with unknown surface/);
  assert.match(markdown, /\[Way 7\]\(https:\/\/www\.openstreetmap\.org\/way\/7\) \(Back Trail\): no `surface` tag\./);
  assert.match(markdown, /\[Way 8\]\(.*\): unrecognised surface "\\`dirt\\`\\\|\\<b\\>"\./);

  writeLayer(next, { ...overlay, features: [...overlay.features, { ...overlay.features[0], id: 'way/2' }] });
  run();
  const pr = readFileSync(join(delta, 'body.md'), 'utf8');
  assert.match(pr, /`bike-infrastructure\.geojson`: 1 added, 0 removed, 0 changed/);
  assert.doesNotMatch(pr, /Warning: 0 racks removed/);
  assert.ok(pr.includes(markdown.trim()));
});
