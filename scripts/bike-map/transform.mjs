import { cityBoundary, isPosition } from './clipping.mjs';
import { AMENITIES, BIKE_ACCESS, CONNECTIONS, FACILITY_KEYS, LEGACY, NETWORKS, TRAILS } from './query.mjs';

export const LAYERS = ['bike-infrastructure', 'bike-signed-routes', 'bike-amenities'];
const PAVED = new Set(['paved', 'asphalt', 'chipseal', 'concrete', 'concrete:lanes',
  'concrete:plates', 'paving_stones', 'sett', 'cobblestone', 'unhewn_cobblestone', 'metal', 'wood']);
const UNPAVED = new Set(['unpaved', 'gravel', 'fine_gravel', 'compacted', 'pebblestone',
  'ground', 'dirt', 'earth', 'grass', 'grass_paver', 'sand', 'mud', 'woodchips', 'rock', 'clay']);
const PATHS = new Set(['path', 'footway', 'pedestrian', 'track']);
const RESTRICTED = new Set(['no', 'private', 'customers', 'permit']);
const FACILITY = new Set(['lane', 'track']);
const CLIENT_TAGS = ['name', 'fee', 'opening_hours'];
const RIDING_DIRECTIONS = new Set(['yes', 'no', '-1']);
const EXPLICITLY_ONEWAY = new Set(['yes', '1', 'true']);
const textOrder = (a, b) => a < b ? -1 : a > b ? 1 : 0;

function validBuffer(value) {
  return value === 'yes' || value === 'no' ||
    /^\d+(?:\.\d+)?(?:\s*(?:m|cm|mm|ft|in))?$/.test(value) ||
    /^\d+'\d+"$/.test(value);
}

function feature(id, geometry, properties) {
  return { type: 'Feature', id, geometry, properties };
}

function tagsOf(element) {
  if (!['node', 'way', 'relation'].includes(element?.type) ||
      !Number.isSafeInteger(element.id) || element.id <= 0) {
    throw new Error('Invalid Overpass element identifier');
  }
  const { tags = {} } = element;
  if (!tags || typeof tags !== 'object' || Array.isArray(tags) ||
      Object.values(tags).some((value) => typeof value !== 'string')) {
    throw new Error(`Invalid tags for ${element.type}/${element.id}`);
  }
  return tags;
}

function canCycle(tags) {
  if (RESTRICTED.has(tags.bicycle) || tags.bicycle === 'dismount') return false;
  return !RESTRICTED.has(tags.access) || BIKE_ACCESS.includes(tags.bicycle);
}

function surface(value) {
  return PAVED.has(value) ? 'paved' : UNPAVED.has(value) ? 'unpaved' : 'unknown';
}

function roadFacilities(tags) {
  const { cycleway } = tags;
  // An unsuffixed modern lane or track follows the driving side on a one-way.
  const generalDirection = tags.oneway === '-1' ? '-1'
    : EXPLICITLY_ONEWAY.has(tags.oneway) || (tags.junction === 'roundabout' && tags.oneway === undefined) ? 'yes' : null;
  const sideKeys = FACILITY_KEYS.slice(0, -1);
  if (LEGACY.has(cycleway) && sideKeys.every((key) => tags[key] === undefined)) {
    const facility = LEGACY.get(cycleway);
    return FACILITY.has(facility) ? [details('centre', facility, ['cycleway'], true)] : [];
  }

  return ['left', 'right'].flatMap((side) => {
    const keys = [`cycleway:${side}`, 'cycleway:both', 'cycleway'];
    const key = keys.find((key) => tags[key] !== undefined);
    if (!key) return [];
    if (key === 'cycleway' && (LEGACY.has(cycleway) ||
        (generalDirection === 'yes' && side === 'left') ||
        (generalDirection === '-1' && side === 'right'))) return [];
    const value = tags[key];
    const legacy = LEGACY.has(value);
    const facility = legacy ? LEGACY.get(value) : value;
    return FACILITY.has(facility) ? [details(side, facility, keys, legacy)] : [];
  });

  function details(side, facility, keys, legacy) {
    const perSide = (suffix) => keys.map((key) => tags[`${key}:${suffix}`]).find((tag) => tag !== undefined);
    const physical = perSide('separation')?.split(';').some((part) => part.trim() === 'kerb');
    const buffer = keys.map((key) => tags[`${key}:buffer`]?.trim()).find(validBuffer);
    const direction = perSide('oneway') ??
      (legacy && generalDirection ? (generalDirection === '-1' ? 'yes' : '-1') : undefined);
    return {
      category: facility === 'track' || physical ? 'bike-path' : 'painted-lane',
      facility,
      side,
      ...(buffer !== undefined && { buffer }),
      ...(RIDING_DIRECTIONS.has(direction) && { oneway: direction }),
    };
  }
}

function infrastructure(way, tags, geometry) {
  const osm = `way/${way.id}`;
  const props = {
    osm,
    surface: surface(tags.surface),
    ...(tags.name && { name: tags.name }),
    ...(RIDING_DIRECTIONS.has(tags['oneway:bicycle']) && { bicycleOneway: tags['oneway:bicycle'] }),
  };
  const category = CONNECTIONS.has(way.id) ? 'connection'
    : TRAILS.has(way.id) ? 'trail'
    : tags.highway === 'cycleway' ? 'bike-path'
    : PATHS.has(tags.highway) && BIKE_ACCESS.includes(tags.bicycle) ? 'trail' : null;
  // Trails without a recognised surface draw as unpaved and are reported for retagging.
  if (category === 'trail' && props.surface === 'unknown') props.surface = 'unpaved';
  if (category) return [feature(osm, geometry, { ...props, category })];
  return roadFacilities(tags).map((facility) =>
    feature(`${osm}/${facility.side}`, geometry, { ...props, ...facility }));
}

const unsigned = (tags) => tags.signed === 'no' || tags.unsigned === 'yes' || tags['signed:bicycle'] === 'no';

export function buildBikeMap(json, boundaryGeometry) {
  if (!Array.isArray(json?.elements) || !json.elements.length || json.remark ||
      typeof json.osm3s?.timestamp_osm_base !== 'string' ||
      !Number.isFinite(Date.parse(json.osm3s.timestamp_osm_base))) {
    throw new Error('Invalid, incomplete, or empty Overpass bike-map response');
  }
  const boundary = cityBoundary(boundaryGeometry);
  const ways = new Map(), routes = new Map(), points = new Map();
  for (const element of json.elements) {
    const tags = tagsOf(element);
    if (AMENITIES.includes(tags.amenity) && (element.type === 'node' || 'center' in element || !('geometry' in element))) {
      points.set(`${element.type}/${element.id}`, element);
    }
    if (element.type === 'way' && (!AMENITIES.includes(tags.amenity) || 'geometry' in element)) {
      ways.set(element.id, element);
    }
    if (element.type === 'relation' && tags.type === 'route' &&
        ['bicycle', 'mtb'].includes(tags.route) && NETWORKS.includes(tags.network) && !unsigned(tags)) {
      routes.set(element.id, element);
    }
  }

  const routeMembers = new Map();
  for (const relation of routes.values()) {
    if (!Array.isArray(relation.members) || !relation.members.length || relation.members.some((member) =>
      !member || !['node', 'way', 'relation'].includes(member.type) ||
      !Number.isSafeInteger(member.ref) || member.ref <= 0)) {
      throw new Error(`Invalid members for relation/${relation.id}`);
    }
    const { network, name, ref } = relation.tags;
    const descriptor = { osm: `relation/${relation.id}`, network, ...(name && { name }), ...(ref && { ref }) };
    for (const id of new Set(relation.members.filter((member) => member.type === 'way').map((member) => member.ref))) {
      if (!routeMembers.has(id)) routeMembers.set(id, []);
      routeMembers.get(id).push(descriptor);
    }
  }

  const infra = [], signed = [], amenities = [], legacy = [], unknownSurfaces = [];
  for (const way of ways.values()) {
    if (!Array.isArray(way.geometry) || way.geometry.length < 2 ||
        way.geometry.some((point) => !isPosition([point?.lon, point?.lat]))) {
      throw new Error(`Invalid geometry for way/${way.id}`);
    }
    const geometry = boundary.clipLine(way.geometry.map(({ lon, lat }) => [lon, lat]));
    if (!geometry) continue;
    const tags = way.tags ?? {}, osm = `way/${way.id}`;
    const legacyTags = FACILITY_KEYS.filter((key) => LEGACY.has(tags[key]));
    if (legacyTags.length) legacy.push({
      id: way.id,
      ...(tags.name && { name: tags.name }),
      tags: Object.fromEntries(legacyTags.map((key) => [key, tags[key]])),
    });
    if (!canCycle(tags)) continue;
    const lines = infrastructure(way, tags, geometry);
    infra.push(...lines);
    if (surface(tags.surface) === 'unknown' && lines.some((line) => line.properties.category === 'trail')) {
      unknownSurfaces.push({
        id: way.id,
        ...(tags.name && { name: tags.name }),
        ...(tags.surface !== undefined && { surface: tags.surface }),
      });
    }
    const memberships = routeMembers.get(way.id) ?? [];
    const local = tags.lcn === 'yes' && !unsigned(tags);
    // A bike path already shows the way, so the route line would only clutter it.
    const bikePath = lines.some((line) => line.properties.category === 'bike-path');
    if (!bikePath && (memberships.length || local)) signed.push(feature(osm, geometry, {
      osm,
      ...(local && { local: true, ...(tags.name && { name: tags.name }), ...(tags.ref && { ref: tags.ref }) }),
      routes: memberships.sort((a, b) => textOrder(a.osm, b.osm)),
    }));
  }

  for (const [osm, element] of points) {
    const tags = element.tags;
    if (RESTRICTED.has(tags.access) || (tags.amenity === 'toilets' && RESTRICTED.has(tags['toilets:access'])) ||
        (tags.amenity === 'drinking_water' && (tags.indoor === 'yes' || tags.drinking_water === 'no'))) continue;
    const location = element.type === 'node' ? element : element.center;
    const position = [location?.lon, location?.lat];
    if (!isPosition(position)) throw new Error(`Invalid location for ${osm}`);
    if (!boundary.contains(position)) continue;
    const geometry = { type: 'Point', coordinates: position.map((value) => +value.toFixed(6)) };
    amenities.push(feature(osm, geometry, {
      osm,
      amenity: tags.amenity,
      ...Object.fromEntries(CLIENT_TAGS.filter((key) => tags[key]).map((key) => [key, tags[key]])),
    }));
  }

  const metadata = { source: 'OpenStreetMap contributors', license: 'ODbL-1.0', osm_base: json.osm3s.timestamp_osm_base };
  for (const [i, layer] of [infra, signed, amenities].entries()) {
    if (!layer.length) throw new Error(`No ${LAYERS[i]} features in Guelph; keeping the previous data`);
  }
  for (const kind of AMENITIES) {
    if (!amenities.some((item) => item.properties.amenity === kind)) {
      throw new Error(`No ${kind} features in Guelph; keeping the previous data`);
    }
  }
  return {
    layers: Object.fromEntries([infra, signed, amenities].map((features, i) => [
      LAYERS[i], { type: 'FeatureCollection', metadata, features: features.sort((a, b) => textOrder(a.id, b.id)) },
    ])),
    legacy: legacy.sort((a, b) => a.id - b.id),
    unknownSurfaces: unknownSurfaces.sort((a, b) => a.id - b.id),
  };
}
