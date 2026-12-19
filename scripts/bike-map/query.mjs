export const CITY_RELATION = 7486148;

// BikeLane, BikePath_SharedPath, Trail, Connections, SignedBicycleRoutes,
// PublicBikeRepairStation, PublicDrinkingFountains, and PublicWashrooms:
// adapted from guelphbikemap c0077779a74fddb6995cc40d34d18ed55e8aafcd.
// Use a bounding box for candidates so clipping can retain boundary-crossing
// geometry. Apply access, facility precedence, and exact city clipping locally.

// The upstream shortcuts don't share a reliable distinguishing tag. Keep
// their cartographic designation here, not in the path/trail queries.
export const CONNECTIONS = new Set([
  26661392, 34616203, 35510579, 35517436, 89385575, 144841928,
  177578020, 178084478, 208353516, 208487893, 208491770, 241350951,
  259149241, 287554307, 328208067, 358946147, 399346995, 617111237,
  711504158, 732211482, 875180580, 876592717, 877631488, 929094280,
  933735017, 1308931924, 1309058474, 1322713941, 1323029829,
  1327918568, 1387623794,
]);

// The Woodlawn Memorial Park stretch is a trail; the same tags also
// occur on dedicated paths elsewhere. Retain the upstream distinction.
export const TRAILS = new Set([
  25654985, // Upstream trail without the bicycle access tag.
  619825450, 632266950, 632266952, 719969693, 858762036, 858762037,
  858762040, 858762041, 1175214715, 1175214716,
]);

export const FACILITY_KEYS = ['cycleway:left', 'cycleway:right', 'cycleway:both', 'cycleway'];
export const LEGACY = new Map([
  ['opposite', null],
  ['opposite_lane', 'lane'],
  ['opposite_track', 'track'],
  ['opposite_share_busway', 'share_busway'],
]);
export const AMENITIES = ['bicycle_repair_station', 'drinking_water', 'toilets'];
export const NETWORKS = ['lcn', 'rcn', 'ncn', 'icn'];
export const BIKE_ACCESS = ['yes', 'designated', 'permissive', 'official'];
const exact = (values) => `^(${values.join('|')})$`;

export function bikeMapQuery([west, south, east, north]) {
  const bbox = `(${south},${west},${north},${east})`;
  const facility = exact(['lane', 'track', ...LEGACY.keys()]);
  return `[out:json][timeout:120];
rel["type"="route"]["route"~"^(bicycle|mtb)$"]["network"~"${exact(NETWORKS)}"]${bbox}->.routes;
(
  ${FACILITY_KEYS.map((key) => `way["${key}"~"${facility}"]${bbox};`).join('\n  ')}
  way["highway"="cycleway"]${bbox};
  way["highway"~"^(path|footway|pedestrian|track)$"]["bicycle"~"${exact(BIKE_ACCESS)}"]${bbox};
  way(id:${[...CONNECTIONS, ...TRAILS].join(',')})${bbox};
  way["lcn"="yes"]${bbox};
  way(r.routes)${bbox};
);
out geom;
.routes out body;
nwr["amenity"~"${exact(AMENITIES)}"]${bbox};
out tags center;`;
}
