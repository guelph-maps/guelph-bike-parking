(function () {
  'use strict';

  const params = new URLSearchParams(location.search);
  const framed = window.self !== window.top;
  const compact = params.get('embed') === '1' || (params.get('embed') !== '0' && framed);
  const city = [[43.505, -80.300], [43.585, -80.185]];
  const minZoom = 11.5;
  const maxZoom = 19;
  const $ = id => document.getElementById(id);
  const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const map = L.map('map', {
    minZoom, maxZoom, zoomSnap: 0.5, zoomControl: false, scrollWheelZoom: !compact,
    zoomAnimation: motion, fadeAnimation: motion, markerZoomAnimation: motion
  });

  function number(value) {
    return value && /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN;
  }

  function view(lat, lng, zoom) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { centre: [lat, lng], zoom: Number.isFinite(zoom) ? Math.max(minZoom, Math.min(maxZoom, zoom)) : 16 };
  }

  const fragment = location.hash.slice(1).split('/').map(number);
  const initial = view(number(params.get('lat')), number(params.get('lng')), number(params.get('zoom'))) ||
    (fragment.length === 3 && Number.isFinite(fragment[0]) && view(fragment[1], fragment[2], fragment[0]));
  const setInitialView = () => initial
    ? map.setView(initial.centre, initial.zoom)
    : map.fitBounds(city, { padding: [8, 8] });

  if (compact || framed) {
    const full = new URL('/map/', location.href);
    for (const key of ['lat', 'lng', 'zoom', 'legend', 'repair', 'water', 'washrooms', 'search']) {
      if (params.has(key)) full.searchParams.set(key, params.get(key));
    }
    full.hash = location.hash;
    $('full-map').href = full.href;
    $('full-map').hidden = false;
  }
  if (compact) {
    map.on('click focus', () => map.scrollWheelZoom.enable());
    $('map').addEventListener('mouseleave', () => map.scrollWheelZoom.disable());
    $('map').addEventListener('blur', () => map.scrollWheelZoom.disable());
  }

  const lines = {
    'bike-path': { colour: '#174e76', width: 4, casing: '#fff' },
    'painted-lane': { colour: '#4f2474', width: 2.5 },
    paved: { colour: '#704019', width: 3 },
    unpaved: { colour: '#704019', width: 3, dash: '8 5 1 5' },
    unknown: { colour: '#704019', width: 3, dash: '1 5' },
    connection: { colour: '#07584a', width: 3, dash: '14 7' },
    route: { colour: '#623917', width: 4, dash: '4 24', casing: '#fff', cap: 'butt' }
  };
  const icons = {
    parking: '<path d="M7 18V6h6a4 4 0 0 1 0 8H7" fill="none" stroke="currentColor" stroke-width="3"/>',
    bicycle_repair_station: '<path d="M21 3a6 6 0 0 1-7 8L6 20a2 2 0 0 1-3-3l9-8a6 6 0 0 1 8-7l-4 4 2 2z" fill="currentColor"/>',
    drinking_water: '<path d="M12 2c3 5 7 9 7 13a7 7 0 0 1-14 0c0-4 4-8 7-13z" fill="currentColor"/>',
    toilets: '<path d="M4 3h4v8h13a7 7 0 0 1-6 7v3H8v-6H4z" fill="currentColor"/>'
  };
  const amenities = {
    bicycle_repair_station: { option: 'repair', label: 'Bike repair stations', singular: 'Bike repair station' },
    drinking_water: { option: 'water', label: 'Drinking water', singular: 'Drinking water' },
    toilets: { option: 'washrooms', label: 'Washrooms', singular: 'Washroom' }
  };

  function icon(kind) {
    return `<svg class="bike-point-glyph" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">${icons[kind]}</svg>`;
  }

  function sample(style) {
    const stroke = (colour, width) => `<path d="M6 8h42" stroke="${colour}" stroke-width="${width}" stroke-linecap="${style.cap || 'round'}"${style.dash ? ` stroke-dasharray="${style.dash}"` : ''}/>`;
    return `<svg width="54" height="16" viewBox="0 0 54 16" aria-hidden="true">${style.casing ? stroke(style.casing, style.width + 2) : ''}${stroke(style.colour, style.width)}</svg>`;
  }

  const amenityLayers = {};
  const key = $('map-key');
  const keyList = document.createElement('ul');
  $('key-items').append(keyList);

  function keyItem(label, graphic, parent = keyList) {
    const li = document.createElement('li');
    const row = document.createElement('div');
    row.className = 'bike-key-item';
    row.innerHTML = graphic;
    row.append(document.createTextNode(label));
    li.append(row);
    parent.append(li);
    return li;
  }

  keyItem('Bike Path/Shared Path', sample(lines['bike-path']));
  keyItem('Painted Bike Lane', sample(lines['painted-lane']));
  const surfaces = document.createElement('ul');
  keyItem('Trail', '').append(surfaces);
  keyItem('Paved', sample(lines.paved), surfaces);
  keyItem('Unpaved', sample(lines.unpaved), surfaces);
  keyItem('Unknown surface', sample(lines.unknown), surfaces);
  keyItem('Signed Bike Route', sample(lines.route));
  keyItem('Connection', sample(lines.connection));
  keyItem('Bike parking', icon('parking'));
  for (const [kind, { option, label }] of Object.entries(amenities)) {
    const layer = amenityLayers[kind] = L.layerGroup();
    const row = keyItem('', '').firstElementChild;
    const control = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = params.get(option) !== '0';
    control.append(input);
    control.insertAdjacentHTML('beforeend', icon(kind));
    control.append(document.createTextNode(label));
    row.append(control);
    if (input.checked) layer.addTo(map);
    input.addEventListener('change', () => input.checked ? layer.addTo(map) : layer.remove());
  }
  const legend = params.get('legend');
  key.hidden = legend === '0';
  key.open = legend === 'open' || (legend !== 'closed' && !compact && !matchMedia('(max-width: 640px)').matches);
  key.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !key.open) return;
    key.open = false;
    key.querySelector('summary').focus();
  });
  new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true })).observe($('map'));

  const problems = new Map();
  function status(source, message) {
    if (message) problems.set(source, message);
    else problems.delete(source);
    $('map-status').textContent = [...problems.values()].join(' ');
  }

  const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
  const street = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom, crossOrigin: 'anonymous', attribution
  });
  const style = bikeStyle(BikeBasemap.url);
  style.layers = style.layers.filter(layer =>
    !/-bike-|^poi-|^path-name$|-dismount$/.test(layer.id));
  // Keep paths as neutral geographic context, not as a second cycling overlay.
  for (const layer of style.layers.filter(layer => layer.id.endsWith('-foot'))) {
    layer.filter = layer.filter[1];
  }
  const bmPane = map.createPane('bikeBasemap');
  bmPane.style.zIndex = 200;
  bmPane.setAttribute('aria-hidden', 'true');
  let cycleBase;
  let gl;
  function fallBack() {
    if (gl && map.hasLayer(cycleBase)) cycleBase.remove();
    if (navigator.onLine) {
      status('basemap', 'Cycling basemap unavailable. Showing the street map.');
      street.addTo(map);
    } else {
      street.remove();
      status('basemap', 'Basemap unavailable offline. Available layers are still shown.');
    }
  }
  street.on('tileerror', () => status('basemap', 'Some street map tiles are unavailable.'));
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution(attribution);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  setInitialView();
  try {
    cycleBase = L.maplibreGL({ style, pane: 'bikeBasemap', attributionControl: false });
    cycleBase.addTo(map);
    gl = cycleBase.getMaplibreMap();
  } catch (error) {
    console.warn('Cycling basemap unavailable:', error);
    if (cycleBase && map.hasLayer(cycleBase)) {
      // Unregister the Leaflet handlers without calling the adapter's WebGL teardown.
      cycleBase.onRemove = () => bmPane.replaceChildren();
      cycleBase.remove();
    }
    fallBack();
  }
  if (gl) {
    gl.getCanvas().tabIndex = -1;
    gl.on('error', ({ sourceId }) => { if (sourceId === 'guelph') fallBack(); });
  }
  const autoSave = !compact && !framed && !navigator.connection?.saveData;
  if (!compact && !framed && window.caches) {
    const save = $('offline-save');
    const remove = $('offline-remove');
    $('offline-map').hidden = false;
    L.DomEvent.disableClickPropagation($('offline-map'));
    L.DomEvent.disableScrollPropagation($('offline-map'));
    save.addEventListener('click', () => {
      if (save.getAttribute('aria-disabled') === 'false') BikeBasemap.save();
    });
    remove.addEventListener('click', async () => {
      if (remove.getAttribute('aria-disabled') !== 'false') return;
      try { await BikeBasemap.remove(); }
      catch (error) {
        console.warn('Could not remove saved map:', error);
        $('offline-status').textContent = 'Could not remove the saved basemap.';
      }
    });
    BikeBasemap.onChange(s => {
      save.setAttribute('aria-disabled', String(!s.info || s.status === 'downloading' || s.info.url === s.saved?.url));
      remove.setAttribute('aria-disabled', String(!s.saved || s.status === 'downloading'));
      $('offline-status').textContent = s.error ? (s.saved ? 'Saved basemap available; update unavailable.' : 'Could not save or load the cycling basemap.') : {
        checking: 'Checking for a saved basemap.',
        online: 'The cycling basemap is not saved on this device.',
        downloading: 'Saving the cycling basemap…',
        saved: 'Cycling basemap saved on this device.',
        outdated: 'Saved basemap available; an update is available.',
        unavailable: 'Cycling basemap unavailable.'
      }[s.status];
    });
  }
  const saveAfter = autoSave && Promise.race([
    Promise.all([
      document.readyState === 'complete' ? null : new Promise(resolve => window.addEventListener('load', resolve, { once: true })),
      gl && new Promise(resolve => gl.once('idle', resolve))
    ]),
    new Promise(resolve => setTimeout(resolve, 15000))
  ]);
  BikeBasemap.onChange(s => { if (s.status === 'unavailable') fallBack(); });
  BikeBasemap.start({ autoSave, saveAfter, streamOnly: framed });
  window.addEventListener('offline', () => {
    if (!BikeBasemap.state().saved) fallBack();
  });
  window.addEventListener('online', () => {
    if (!gl || !map.hasLayer(cycleBase)) fallBack();
  });
  if (!framed && !compact && navigator.serviceWorker) {
    navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Offline app unavailable:', error));
  }

  function popup(marker, title, properties, kind) {
    const content = document.createElement('div');
    const heading = document.createElement('strong');
    heading.textContent = title;
    heading.tabIndex = -1;
    content.append(heading);
    if (kind !== 'parking') {
      for (const text of [
        properties.fee === 'yes' ? 'Fee required' : properties.fee === 'no' ? 'No fee' : '',
        properties.opening_hours && `Opening hours: ${properties.opening_hours}`
      ].filter(Boolean)) {
        const p = document.createElement('p');
        p.textContent = text;
        content.append(p);
      }
      if (/^(node|way|relation)\/\d+$/.test(properties.osm)) {
        const link = document.createElement('a');
        link.href = `https://www.openstreetmap.org/${properties.osm}`;
        link.textContent = 'Details on OpenStreetMap';
        content.append(document.createElement('br'), link);
      }
    }
    marker.bindPopup(content, { maxWidth: 230 });
    function restoreFocus() {
      (marker.getElement()?.isConnected ? marker.getElement() : $('map')).focus({ preventScroll: true });
    }
    marker.on('popupopen', ({ popup }) => {
      const element = popup.getElement();
      element.setAttribute('role', 'dialog');
      element.setAttribute('aria-label', title);
      const close = element.querySelector('.leaflet-popup-close-button');
      close.setAttribute('aria-label', `Close ${title} popup`);
      heading.focus({ preventScroll: true });
      close.onclick = restoreFocus;
      element.onkeydown = event => {
        if (event.key !== 'Escape' && !(event.key === ' ' && event.target === close)) return;
        event.preventDefault();
        event.stopPropagation();
        marker.closePopup();
        restoreFocus();
      };
    });
    marker.on('popupclose', ({ popup }) => {
      if (!popup.getElement().contains(document.activeElement)) return;
      restoreFocus();
    });
  }

  const NamedIcon = L.DivIcon.extend({
    createIcon(old) {
      const el = L.DivIcon.prototype.createIcon.call(this, old);
      el.setAttribute('aria-label', this.options.label);
      return el;
    }
  });

  function point(feature, kind) {
    const p = feature.properties;
    const title = (kind === 'parking' ? 'Bike parking' : amenities[kind].singular) +
      (p.name ? `: ${p.name}` : kind === 'parking' && p.description ? `: ${p.description}` : '');
    const marker = L.marker(L.GeoJSON.coordsToLatLng(feature.geometry.coordinates), {
      title,
      icon: new NamedIcon({
        className: `bike-pin bike-pin-${kind}`, label: title, html: icon(kind),
        iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -11]
      })
    });
    marker.on('add', () => {
      marker.getElement().onkeydown = event => {
        if (event.key !== ' ') return;
        event.preventDefault();
        event.stopPropagation();
        marker.openPopup();
      };
    });
    popup(marker, title, p, kind);
    return marker;
  }

  const parking = L.markerClusterGroup({
    animate: false, showCoverageOnHover: false,
    maxClusterRadius: zoom => zoom <= 12 ? 60 : zoom === 13 ? 45 : zoom === 14 ? 34 : 18,
    iconCreateFunction(cluster) {
      const count = cluster.getChildCount();
      return new NamedIcon({
        className: 'bike-cluster', label: `Zoom to ${count} bike parking locations`,
        html: `<span aria-hidden="true">${count}</span>`, iconSize: [34, 34]
      });
    }
  }).addTo(map);
  parking.on('clusterclick clusterkeypress', ({ originalEvent, layer }) => {
    if (!originalEvent || originalEvent.type !== 'keypress' || originalEvent.key !== 'Enter') return;
    const children = layer.getAllChildMarkers();
    requestAnimationFrame(() => {
      // Don't steal focus if the visitor already moved on to another control.
      if (![originalEvent.target, $('map'), document.body].includes(document.activeElement)) return;
      const visible = children.map(marker => parking.getVisibleParent(marker)?.getElement())
        .find(element => element?.isConnected && element !== layer.getElement());
      (visible || $('map')).focus({ preventScroll: true });
    });
  });
  $('map').addEventListener('keydown', event => {
    if (event.key !== ' ' || !event.target.classList.contains('bike-cluster')) return;
    event.preventDefault();
    event.target.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', keyCode: 13, bubbles: true }));
  });

  const offsets = [];
  function shifted(coords, side) {
    const distance = (side === 'left' ? -1 : 1) * (map.getZoom() >= 16 ? 5 : 3);
    const pixels = coords.map(c => map.project(L.GeoJSON.coordsToLatLng(c)));
    function normal(a, b) {
      const d = b.subtract(a);
      const length = Math.hypot(d.x, d.y);
      return length ? L.point(-d.y / length, d.x / length) : L.point(0, 0);
    }
    return pixels.map((p, i) => {
      const before = i && normal(pixels[i - 1], p);
      const after = i < pixels.length - 1 && normal(p, pixels[i + 1]);
      const n = before && after ? before.add(after).divideBy(Math.max(0.5, 1 + before.x * after.x + before.y * after.y)) : before || after;
      return map.unproject(n ? p.add(n.multiplyBy(distance)) : p);
    });
  }

  function line(coords, paint, side, pane) {
    const offset = side === 'left' || side === 'right';
    const latlngs = offset ? shifted(coords, side) : coords.map(L.GeoJSON.coordsToLatLng);
    const options = { pane, interactive: false, dashArray: paint.dash, color: paint.colour, weight: paint.width, lineCap: paint.cap || 'round' };
    const strokes = [];
    if (paint.casing) strokes.push(L.polyline(latlngs, { ...options, color: paint.casing, weight: paint.width + 2 }).addTo(map));
    strokes.push(L.polyline(latlngs, options).addTo(map));
    if (offset) offsets.push({ coords, side, strokes });
  }

  map.createPane('signedRoutes').style.zIndex = 410;
  function drawLines(features, routes = false) {
    for (const { geometry, properties: p } of features) {
      const paint = routes ? lines.route : p.category === 'trail' ? (lines[p.surface] || lines.unknown) : lines[p.category];
      const segments = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
      for (const coords of segments) line(coords, paint, p.side, routes ? 'signedRoutes' : 'overlayPane');
    }
  }
  map.on('zoomend', () => {
    for (const { coords, side, strokes } of offsets) {
      const latlngs = shifted(coords, side);
      for (const stroke of strokes) stroke.setLatLngs(latlngs);
    }
  });

  async function load(file, label, render) {
    try {
      const url = `/data/${file}.geojson`;
      const cacheDirectly = !framed && !navigator.serviceWorker?.controller && window.caches;
      const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const copy = cacheDirectly && response.clone();
      const data = await response.json();
      if (data.type !== 'FeatureCollection' || !Array.isArray(data.features)) throw new Error('Invalid GeoJSON');
      render(data.features);
      if (copy) caches.open('data-v1').then(cache => cache.put(url, copy))
        .catch(error => console.warn(`Could not save ${label}:`, error));
    } catch (error) {
      console.warn(`Could not load ${label}:`, error);
      status(file, `${label} unavailable.`);
    }
  }
  load('bike-infrastructure', 'Cycling infrastructure', drawLines);
  load('bike-signed-routes', 'Signed bike routes', features => drawLines(features, true));
  load('bike-parking', 'Bike parking', features => parking.addLayers(features
    .filter(({ properties }) => properties.access !== 'private' && properties.access !== 'no')
    .map(feature => point(feature, 'parking'))));
  load('bike-amenities', 'Bike repair stations, drinking water, and washrooms', features => {
    for (const feature of features) {
      const kind = feature.properties.amenity;
      if (Object.hasOwn(amenityLayers, kind)) point(feature, kind).addTo(amenityLayers[kind]);
    }
  });

  if (params.get('search') !== '0') {
    const form = $('place-search');
    const input = $('place-query');
    const panel = $('search-results');
    const list = panel.querySelector('ul');
    let pending;
    form.hidden = false;
    form.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || panel.hidden) return;
      pending?.abort();
      panel.hidden = true;
      input.focus();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const query = input.value.trim();
      if (!query) return;
      pending?.abort();
      const request = pending = new AbortController();
      const url = new URL('https://photon.komoot.io/api/');
      url.search = new URLSearchParams({ q: query, limit: '5', lang: 'en', bbox: '-80.335,43.475,-80.140,43.605', lat: '43.5448', lon: '-80.2482' });
      panel.hidden = false;
      list.replaceChildren();
      $('search-status').textContent = 'Searching…';
      try {
        const response = await fetch(url, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { features } = await response.json();
        if (request.signal.aborted) return;
        for (const { geometry, properties: p } of features) {
          const li = document.createElement('li');
          const button = document.createElement('button');
          button.type = 'button';
          const address = [p.housenumber, p.street].filter(Boolean).join(' ');
          button.textContent = [...new Set([p.name, address, p.city].filter(Boolean))].join(', ') || 'Unnamed place';
          button.addEventListener('click', () => {
            map.setView(L.GeoJSON.coordsToLatLng(geometry.coordinates), 17);
            panel.hidden = true;
            $('map').focus({ preventScroll: true });
          });
          li.append(button);
          list.append(li);
        }
        $('search-status').textContent = features.length ? `${features.length} results` : 'No places found.';
      } catch (error) {
        if (request.signal.aborted) return;
        console.warn('Map search unavailable:', error);
        $('search-status').textContent = 'Address and place search is unavailable.';
      }
    });
  }
})();
