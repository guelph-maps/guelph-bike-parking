export const USER_AGENT = 'guelph-bike-parking (https://github.com/guelph-maps/guelph-bike-parking)';

// The two servers behind overpass-api.de can still answer when its queue is full.
const ENDPOINTS = [
  { url: 'https://overpass-api.de/api/interpreter', ms: 190_000 },
  { url: 'https://lz4.overpass-api.de/api/interpreter', ms: 190_000 },
  { url: 'https://z.overpass-api.de/api/interpreter', ms: 190_000 },
  { url: 'https://overpass.kumi.systems/api/interpreter', ms: 45_000 },
  { url: 'https://overpass.private.coffee/api/interpreter', ms: 45_000 },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchOverpass(query, fallback) {
  const deadline = Date.now() + 600_000;
  const endpoints = fallback ? [...ENDPOINTS, fallback] : ENDPOINTS;
  let lastError;
  for (let attempt = 1; Date.now() < deadline; attempt++) {
    for (const { url, ms, get } of endpoints) {
      const left = deadline - Date.now();
      if (left <= 0) break;
      const started = Date.now();
      try {
        const data = new URLSearchParams({ data: query });
        const res = await fetch(get ? `${url}?${data}` : url, {
          ...(get ? {} : {
            method: 'POST',
            body: data,
          }),
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': USER_AGENT,
          },
          signal: AbortSignal.timeout(Math.min(ms, left)),
        });
        if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
        const json = await res.json();
        if (!Array.isArray(json.elements)) throw new Error(`${url} → unexpected response`);
        // A query that dies partway may answer 200 with partial data.
        if (json.remark) throw new Error(`${url} → ${json.remark}`);
        if (!json.elements.length) throw new Error(`${url} → no results`);
        console.log(`Overpass answered in ${Math.round((Date.now() - started) / 1000)} s (${url}, attempt ${attempt})`);
        return json;
      } catch (err) {
        lastError = err;
        console.warn(`Overpass request failed after ${Math.round((Date.now() - started) / 1000)} s (${url}, attempt ${attempt}): ${err.message}`);
        await sleep(Math.max(0, Math.min(2000, deadline - Date.now())));
      }
    }
    await sleep(Math.max(0, Math.min(30_000, deadline - Date.now())));
  }
  throw lastError ?? new Error('Overpass time budget exhausted');
}

// Keep one feature per line so a refresh diff shows each changed feature.
export function geojsonText({ features, ...rest }) {
  return JSON.stringify(rest).slice(0, -1) + ',"features":[\n' +
    features.map((f) => JSON.stringify(f)).join(',\n') + '\n]}\n';
}
