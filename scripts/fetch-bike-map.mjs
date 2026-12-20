#!/usr/bin/env node
// Refresh the /map/ overlays independently of the parking datasets.

import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { cityBoundary } from './bike-map/clipping.mjs';
import { publishFiles } from './bike-map/publish.mjs';
import { bikeMapQuery, CITY_RELATION } from './bike-map/query.mjs';
import { buildBikeMap } from './bike-map/transform.mjs';
import { fetchOverpass, geojsonText, USER_AGENT } from './osm-data.mjs';

const [outDir = 'data', reportPath] = process.argv.slice(2);
const boundaryUrl = 'https://nominatim.openstreetmap.org/lookup?' + new URLSearchParams({
  osm_ids: `R${CITY_RELATION}`,
  format: 'geojson',
  polygon_geojson: '1',
});

try {
  const res = await fetch(boundaryUrl, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Guelph boundary lookup returned HTTP ${res.status}`);
  const boundary = (await res.json()).features?.find(({ properties }) =>
    properties?.osm_type === 'relation' && properties.osm_id === CITY_RELATION)?.geometry;
  const { bounds } = cityBoundary(boundary);
  const data = await fetchOverpass(bikeMapQuery(bounds), {
    url: 'https://maps.vk.com/osm/tools/overpass/api/interpreter',
    ms: 130_000,
    get: true,
  });
  const { layers, legacy, unknownSurfaces } = buildBikeMap(data, boundary);
  const files = Object.entries(layers).map(([name, layer]) => ({
    name: `${name}.geojson`,
    text: geojsonText(layer),
    count: layer.features.length,
  }));
  const bytes = files.reduce((sum, { text }) => sum + Buffer.byteLength(text), 0);
  const gzipBytes = files.reduce((sum, { text }) => sum + gzipSync(text).length, 0);
  if (bytes > 2_000_000 || gzipBytes > 250_000) {
    throw new Error(`Bike-map files exceed the size budget (${bytes} bytes, ${gzipBytes} gzip)`);
  }
  const outputs = files.map(({ name, text }) => ({ path: join(outDir, name), text }));
  if (reportPath) {
    outputs.push({ path: reportPath, text: JSON.stringify({ contraflow: legacy, surfaces: unknownSurfaces }) });
  }
  await publishFiles(outputs);
  for (const { name, count } of files) {
    console.log(`Wrote ${count} features to ${join(outDir, name)}`);
  }
  if (!reportPath && (legacy.length || unknownSurfaces.length)) {
    console.log(`Found ${legacy.length} ways with deprecated contraflow tags and ${unknownSurfaces.length} trails ` +
      'with an unknown surface; supply a report path to save the lists.');
  }
  console.log(`Bike-map data: ${bytes} bytes (${gzipBytes} gzip)`);
} catch (error) {
  console.error(`Bike-map refresh failed: ${error.message}`);
  process.exitCode = 1;
}
