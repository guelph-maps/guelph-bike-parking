import assert from 'node:assert/strict';
import test from 'node:test';

import { cityBoundary } from '../scripts/bike-map/clipping.mjs';
import { buildBikeMap } from '../scripts/bike-map/transform.mjs';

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
    way(1, { highway: 'cycleway', lcn: 'yes' }),
    node(1, 'bicycle_repair_station'), node(2, 'drinking_water'), node(3, 'toilets'),
    ...elements,
  ],
});
const byWay = (layer, id) => layer.features.filter((f) => f.properties.osm === `way/${id}`);

test('clips road direction through disjoint city parts, holes, and edges', () => {
  const city = cityBoundary({
    type: 'MultiPolygon',
    coordinates: [ [rectangle(0, 0, 7, 7), rectangle(2, 2, 5, 5)], [rectangle(8, 0, 9, 1)] ],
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
  ), boundary);
  const infra = layers['bike-infrastructure'];
  assert.deepEqual(byWay(infra, 2).map(({ properties: p }) => [p.side, p.category, p.oneway, p.bicycleOneway]),
    [['right', 'bike-path', '-1', 'no']]);
  assert.deepEqual(byWay(infra, 3).map(({ properties: p }) => [p.side, p.category]),
    [['left', 'painted-lane'], ['right', 'bike-path']]);
  assert.deepEqual(byWay(infra, 4).map(({ properties: p }) => p.category), ['painted-lane', 'painted-lane']);
  assert.deepEqual(byWay(infra, 5).map(({ properties: p }) => p.side), ['left']);
  assert.deepEqual(byWay(infra, 6), []);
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
    route(10, [3, 4, 5, 6, 6], { name: 'Route A', ref: 'A', surface: 'asphalt' }),
    route(11, [6], { route: 'mtb', name: 'Route B' }),
    route(12, [8], { signed: 'no' }),
  );
  const { layers } = buildBikeMap(data, boundary);
  const infra = layers['bike-infrastructure'], signed = layers['bike-signed-routes'];
  const typeOf = (id) => byWay(infra, id).map(({ properties: p }) => [p.category, p.surface]);
  assert.deepEqual(typeOf(358946147), [['connection', 'paved']]);
  assert.deepEqual(typeOf(858762041), [['trail', 'unknown']]);
  assert.deepEqual(typeOf(3), [['trail', 'unpaved']]);
  assert.deepEqual(byWay(infra, 3)[0].geometry.coordinates, [[0, 3], [10, 3]]);
  for (const id of [4, 5, 89385575]) assert.deepEqual(typeOf(id), []);
  assert.deepEqual(typeOf(6), [['trail', 'unknown']]);
  assert.equal(byWay(signed, 5).length, 1);
  assert.deepEqual(byWay(signed, 6).map((f) => f.properties.routes), [[
    { osm: 'relation/10', network: 'lcn', name: 'Route A', ref: 'A' },
    { osm: 'relation/11', network: 'lcn', name: 'Route B' },
  ]]);
  for (const id of [4, 7, 8]) assert.deepEqual(byWay(signed, id), []);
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
