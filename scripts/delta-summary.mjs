#!/usr/bin/env node
// Compares two copies of the map data and writes what changed, for the weekly
// data refresh pull request: title.txt and body.md. Unchanged features don't
// need a pull request, but legacy tags still go in the workflow run summary.
//
//   node scripts/delta-summary.mjs <old-dir> <new-dir> <out-dir> [legacy-tags.json]

import { appendFileSync, readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FACILITY_KEYS, LEGACY } from './bike-map/query.mjs';
import { LAYERS } from './bike-map/transform.mjs';

const [oldDir, newDir, outDir, reportPath] = process.argv.slice(2);
if (!outDir) {
  console.error('Usage: delta-summary.mjs <old-dir> <new-dir> <out-dir> [legacy-tags.json]');
  process.exit(2);
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USER_AGENT = 'guelph-bike-parking (https://github.com/guelph-maps/guelph-bike-parking)';
const OSM = 'https://www.openstreetmap.org';
const MAX_SMALL_CHANGES = 30;
const MILESTONE_STEP = 100;
const MILESTONE_NEAR = 25;

// js/types.js is a browser script, so it's run here with a stand-in window.
const browser = {};
new Function('window', readFileSync(join(ROOT, 'js', 'types.js'), 'utf8'))(browser);
const types = browser.BIKE_PARKING_TYPES;

const read = (dir, name) => {
  const file = join(dir, `${name}.geojson`);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { features: [] };
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byOsm = (geojson) => new Map(geojson.features.map((f) => [f.properties.osm, f]));
const spaces = (geojson) => geojson.features.reduce((sum, f) => sum + (f.properties.capacity || 0), 0);
const fmt = (n) => n.toLocaleString('en-CA');
const count = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const link = (text, osm) => `[${text}](${OSM}/${osm})`;

const oldRacks = read(oldDir, 'bike-parking');
const newRacks = read(newDir, 'bike-parking');
const oldById = byOsm(oldRacks);
const newById = byOsm(newRacks);

const added = newRacks.features.filter((f) => !oldById.has(f.properties.osm));
const removed = oldRacks.features.filter((f) => !newById.has(f.properties.osm));
const changed = newRacks.features.filter((f) => {
  const before = oldById.get(f.properties.osm);
  return before && !same(before, f);
});

// "business" and the like say what kind of operator it is, not who.
function rackName(p) {
  const who = p.name || (/^(business|private|public|yes)$/i.test(p.operator || '') ? '' : p.operator);
  return types.resolve(p.type).label + (who ? `, ${who}` : '');
}

function describeChange(before, after) {
  const a = before.properties;
  const b = after.properties;
  const notes = [];
  if (!same(before.geometry, after.geometry)) notes.push('moved');
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (key === 'osm' || same(a[key], b[key])) continue;
    if (key === 'covered') {
      if (b.covered === undefined) notes.push('no longer says whether it is covered');
      else notes.push(b.covered === 'no' ? 'now marked as not covered' : 'now marked as covered');
    } else if (key === 'capacity') {
      notes.push(b.capacity === undefined ? 'no longer says how many it holds' : `now holds ${fmt(b.capacity)}` +
        (a.capacity === undefined ? '' : ` (was ${fmt(a.capacity)})`));
    } else if (key === 'type') {
      const label = types.resolve(b.type).label;
      const was = types.resolve(a.type).label;
      notes.push(label === was ? `type changed from \`${a.type}\` to \`${b.type}\`` : `now a ${label} (was ${was})`);
    } else {
      notes.push(`${key} changed from ${a[key] ?? 'nothing'} to ${b[key] ?? 'nothing'}`);
    }
  }
  return notes.join(', ');
}

function routeChanges() {
  const before = byOsm(read(oldDir, 'cycle-routes'));
  const after = byOsm(read(newDir, 'cycle-routes'));
  const name = (f) => {
    const n = f.properties.name || 'Unnamed';
    return /\broute$/i.test(n) ? n : `${n} route`; // not "Signed Bicycle Route route"
  };
  const lines = [];
  for (const [id, f] of after) {
    if (!before.has(id)) lines.push(`${link(name(f), id)}: new.`);
    else if (!same(before.get(id), f)) lines.push(`${link(name(f), id)}: redrawn.`);
  }
  for (const [id, f] of before) if (!after.has(id)) lines.push(`${link(name(f), id)}: removed.`);
  return lines;
}

// Racks stay features until the body is written, which adds their changeset comment.
const smallChanges = [...changed, ...routeChanges()];
if (!same(read(oldDir, 'guelph-boundary').features, read(newDir, 'guelph-boundary').features)) {
  smallChanges.push('The city boundary changed.');
}
for (const name of LAYERS) {
  const before = read(oldDir, name).features, after = read(newDir, name).features;
  if (!same(before, after)) {
    const previous = new Map(before.map((f) => [f.id, f]));
    const current = new Map(after.map((f) => [f.id, f]));
    const added = after.filter((f) => !previous.has(f.id)).length;
    const removed = before.filter((f) => !current.has(f.id)).length;
    const changed = after.filter((f) => previous.has(f.id) && !same(previous.get(f.id), f)).length;
    smallChanges.push(`\`${name}.geojson\`: ${added} added, ${removed} removed, ${changed} changed.`);
  }
}

const bikeMapReport = reportPath ? JSON.parse(readFileSync(reportPath, 'utf8')) : null;
const tagging = bikeMapReport
  ? [...legacyReport(bikeMapReport.contraflow), ...surfaceReport(bikeMapReport.surfaces)]
  : [];
if (tagging.length && process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${tagging.join('\n')}\n`);
}
if (!added.length && !removed.length && !smallChanges.length) {
  console.log('No changes to the map data.');
  process.exit(0);
}

async function osmApi(path) {
  const res = await fetch(`https://api.openstreetmap.org/api/0.6/${path}`, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Who last edited each rack and in which changeset, so people can be credited
// and say why. It's a nicety, so if OpenStreetMap doesn't answer the summary
// goes out without names or comments.
async function lastEdits(features) {
  const edits = new Map();
  for (const kind of ['node', 'way', 'relation']) {
    const ids = features.map((f) => f.properties.osm).filter((id) => id.startsWith(`${kind}/`)).map((id) => id.split('/')[1]);
    if (!ids.length) continue;
    try {
      for (const e of (await osmApi(`${kind}s.json?${kind}s=${ids.join(',')}`)).elements) {
        edits.set(`${kind}/${e.id}`, { user: e.user, changeset: e.changeset });
      }
    } catch (err) {
      console.warn(`Couldn't look up who edited these ${kind}s: ${err.message}`);
    }
  }
  return edits;
}

async function changesetComments(ids) {
  const comments = new Map();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 100) {
    try {
      const json = await osmApi(`changesets.json?changesets=${unique.slice(i, i + 100).join(',')}`);
      for (const c of json.changesets) comments.set(c.id, c.tags?.comment || '');
    } catch (err) {
      console.warn(`Couldn't look up changeset comments: ${err.message}`);
    }
  }
  return comments;
}

// A bare @name on GitHub notifies whoever holds that login, and OSM names aren't
// GitHub logins, so an @ inside a name gets a zero-width space after it.
function mapper(name) {
  const text = name.replace(/[\\|[\]]/g, '\\$&').replace(/@/g, '@\u200b');
  return `[${text}](${OSM}/user/${encodeURIComponent(name)})`;
}

// A changeset comment is free text: kept to one line, with nothing in it that
// would break a table, format the text or notify someone on GitHub.
function quote(text) {
  const line = text.replace(/\s+/g, ' ').trim();
  const short = line.length > 140 ? `${line.slice(0, 139).trimEnd()}…` : line;
  return short.replace(/[\\`*_[\]<>|#~]/g, '\\$&').replace(/@/g, '@\u200b');
}

function legacyReport(entries) {
  if (!Array.isArray(entries)) throw new Error('Invalid legacy contraflow report');
  const lines = entries.map(({ id, name, tags }) => {
    if (!Number.isSafeInteger(id) || id < 1 || (name !== undefined && typeof name !== 'string') ||
        !tags || !Object.keys(tags).length ||
        Object.entries(tags).some(([key, value]) => !FACILITY_KEYS.includes(key) || !LEGACY.has(value))) {
      throw new Error('Invalid way or tag in legacy contraflow report');
    }
    const fixes = Object.entries(tags).map(([key, value]) => {
      const replacement = LEGACY.get(value);
      const bicycle = 'check before adding `oneway:bicycle=no`';
      const advice = !replacement ? bicycle
        : key === 'cycleway' ? `confirm the side, then use \`cycleway:left=${replacement}\` or \`cycleway:right=${replacement}\`; ${bicycle}`
        : `use \`${key}=${replacement}\`; ${bicycle}`;
      return `\`${key}=${value}\`: ${advice}`;
    });
    return `- ${link(`Way ${id}`, `way/${id}`)}${name ? ` (${quote(name)})` : ''}: ${fixes.join('; ')}. Confirm the contraflow direction before setting a side-specific \`oneway\` tag.`;
  });
  return ['### Deprecated cycleway tags', '', ...(lines.length ? lines : ['No deprecated contraflow tags found.']), ''];
}

function surfaceReport(entries) {
  if (!Array.isArray(entries)) throw new Error('Invalid trail surface report');
  const lines = entries.map(({ id, name, surface }) => {
    if (!Number.isSafeInteger(id) || id < 1 || (name !== undefined && typeof name !== 'string') ||
        (surface !== undefined && typeof surface !== 'string')) {
      throw new Error('Invalid way in trail surface report');
    }
    const problem = surface === undefined ? 'no `surface` tag' : `unrecognised surface "${quote(surface)}"`;
    return `- ${link(`Way ${id}`, `way/${id}`)}${name ? ` (${quote(name)})` : ''}: ${problem}.`;
  });
  return [
    '### Trails with unknown surface',
    '',
    ...(lines.length
      ? ['These trails are drawn as unpaved until they have a recognised `surface` tag, such as `asphalt` or `gravel`.', '', ...lines]
      : ['Every trail has a recognised surface.']),
    '',
  ];
}

const edits = await lastEdits([...added, ...removed, ...changed]);
const comments = await changesetComments([...edits.values()].map((e) => e.changeset));
const editorOf = (f) => edits.get(f.properties.osm)?.user;
// The comment as plain text; blank when there's none or OpenStreetMap didn't answer.
function commentOf(f) {
  const id = edits.get(f.properties.osm)?.changeset;
  const text = id && comments.get(id);
  return text ? quote(text) : '';
}

const spaceChange = spaces(newRacks) - spaces(oldRacks);
function title() {
  if (removed.length) return `${count(removed.length, 'rack')} removed` + (added.length ? `, ${fmt(added.length)} new` : '');
  if (!added.length) return count(smallChanges.length, 'small change');
  if (!spaceChange) return count(added.length, 'new rack');
  const more = spaceChange > 0 ? 'more' : 'fewer';
  return `${count(added.length, 'new rack')}, ${fmt(Math.abs(spaceChange))} ${more} ${Math.abs(spaceChange) === 1 ? 'space' : 'spaces'}`;
}

// Each mapper's racks sit together, and within them racks with the same comment,
// so the dittos run unbroken. Rows without a name or comment (OpenStreetMap
// didn't answer) go last; otherwise OSM id order stands.
function byMapperAndComment(features) {
  const order = (x, y) => (!x - !y) || x.localeCompare(y, 'en', { sensitivity: 'base' });
  return [...features].sort((a, b) =>
    order(editorOf(a) || '', editorOf(b) || '') || order(commentOf(a), commentOf(b)));
}

// The ditto, between dashes as Russian typesetting writes it, stands for the
// comment in the row above. It never crosses from one mapper to the next: the
// same words from someone else are a different batch.
const DITTO = '⸻″⸻';

function rackTable(features, heading, who) {
  let previous = null;
  const rows = byMapperAndComment(features).map((f) => {
    const p = f.properties;
    const text = commentOf(f);
    const key = `${editorOf(f) || ''}\n${text}`;
    const comment = text && key === previous ? DITTO : text;
    previous = key;
    return `| ${link(rackName(p), p.osm)} | ${p.capacity ?? '?'} | ${editorOf(f) ? mapper(editorOf(f)) : ''} | ${comment} |`;
  });
  return [`**${heading}**`, '', `| Rack | Spaces | ${who} | Changeset comment |`, '|---|---:|---|---|', ...rows, ''];
}

// Values people have started using that the map has no pin for.
const knownTypes = new Set(oldRacks.features.map((f) => f.properties.type));
const unpinned = [...added, ...changed].filter((f) => {
  const raw = f.properties.type;
  return raw && raw !== 'other' && !knownTypes.has(raw) && types.resolve(raw).key === 'other';
});

function milestone() {
  const before = oldRacks.features.length;
  const now = newRacks.features.length;
  const passed = Math.floor(now / MILESTONE_STEP) * MILESTONE_STEP;
  if (passed > before) return `Reached ${fmt(passed)} racks.`;
  const next = passed + MILESTONE_STEP;
  return next - now <= MILESTONE_NEAR ? `${count(next - now, 'rack')} to go until ${fmt(next)}.` : null;
}

function since() {
  const date = oldRacks.metadata?.osm_base;
  if (!date) return '';
  return `Since ${new Date(date).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' })}: `;
}

const thanks = new Map();
for (const f of [...added, ...changed]) {
  const name = editorOf(f);
  if (name) thanks.set(name, (thanks.get(name) || 0) + 1);
}
const thanked = [...thanks].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, n]) => `${mapper(name)} (${n})`);
const thanksLine = thanked.length > 1 ? `${thanked.slice(0, -1).join(', ')} and ${thanked.at(-1)}` : thanked[0];

function smallChangeLine(item) {
  if (typeof item === 'string') return item;
  const comment = commentOf(item);
  return `${link(rackName(item.properties), item.properties.osm)}: ${describeChange(oldById.get(item.properties.osm), item)}.` +
    (comment ? ` — ${comment}` : '');
}

const big = removed.length > 0 && (removed.length >= 10 || removed.length >= oldRacks.features.length * 0.05);
const shown = smallChanges.slice(0, MAX_SMALL_CHANGES);
const hidden = smallChanges.length - shown.length;
const next = milestone();

const body = [
  `### ${title()}`,
  '',
  `${since()}${fmt(oldRacks.features.length)} → ${fmt(newRacks.features.length)} racks, ${fmt(spaces(oldRacks))} → ${fmt(spaces(newRacks))} spaces`,
  '',
  ...(big ? [`**Warning: ${count(removed.length, 'rack')} removed. Check these before merging.**`, ''] : []),
  ...(removed.length ? rackTable(removed, 'Removed racks', 'Last edited by') : []),
  ...(added.length ? rackTable(added, 'New racks', 'Mapped by') : []),
  ...(unpinned.length ? [
    '**Worth a look**',
    '',
    ...unpinned.map((f) => `- ${link('This rack', f.properties.osm)} is tagged \`${f.properties.type}\`, which has no pin, so it shows as "Other".`),
    '',
  ] : []),
  ...(shown.length ? ['**Small changes**', '', ...shown.map((item) => `- ${smallChangeLine(item)}`), ...(hidden ? [`- And ${fmt(hidden)} more.`] : []), ''] : []),
  ...(thanksLine ? [`**Thanks to** ${thanksLine}.`, ''] : []),
  ...(next ? [next, ''] : []),
  ...tagging,
  'Merging updates beta. Publish a data release to put it live.',
  '',
].join('\n');

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'title.txt'), `${title()}\n`);
writeFileSync(join(outDir, 'body.md'), body);
console.log(title());
