(function () {
  'use strict';

  const params = new URLSearchParams(location.search);
  const framed = window.self !== window.top;
  const compact = params.get('embed') === '1' || (params.get('embed') !== '0' && framed);
  const { cityBounds: city, minZoom, maxZoom, zoomSnap, attribution } = MapBasics;
  const overviewMaxZoom = 14;
  const $ = id => document.getElementById(id);
  const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const map = L.map('map', {
    minZoom, maxZoom, zoomSnap, zoomControl: false, scrollWheelZoom: !compact,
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
    'bike-path': { colour: '#984ea3', width: 4, casing: '#fff' },
    'painted-lane': { colour: '#377eb8', width: 2.5 },
    paved: { colour: '#347a37', width: 3 },
    unpaved: { colour: '#347a37', width: 3, dash: '1 5' },
    connection: { colour: '#d73027', width: 2, dash: '6 6' },
    route: { colour: '#c65e00', width: 5, dash: '0 18', casing: '#fff', className: 'bike-route' }
  };
  // Font Awesome Free 7.3.1 solid icons (p, wrench, faucet-drip, restroom), CC BY 4.0, https://fontawesome.com/license/free
  const icons = {
    parking: 'M160 128C160 110.3 174.3 96 192 96L320 96C408.4 96 480 167.6 480 256C480 344.4 408.4 416 320 416L224 416L224 512C224 529.7 209.7 544 192 544C174.3 544 160 529.7 160 512L160 128zM224 352L320 352C373 352 416 309 416 256C416 203 373 160 320 160L224 160L224 352z',
    bicycle_repair_station: 'M541.4 162.6C549 155 561.7 156.9 565.5 166.9C572.3 184.6 576 203.9 576 224C576 312.4 504.4 384 416 384C398.5 384 381.6 381.2 365.8 376L178.9 562.9C150.8 591 105.2 591 77.1 562.9C49 534.8 49 489.2 77.1 461.1L264 274.2C258.8 258.4 256 241.6 256 224C256 135.6 327.6 64 416 64C436.1 64 455.4 67.7 473.1 74.5C483.1 78.3 484.9 91 477.4 98.6L388.7 187.3C385.7 190.3 384 194.4 384 198.6L384 240C384 248.8 391.2 256 400 256L441.4 256C445.6 256 449.7 254.3 452.7 251.3L541.4 162.6z',
    drinking_water: 'M288 96C270.3 96 256 110.3 256 128L160 128C142.3 128 128 142.3 128 160C128 177.7 142.3 192 160 192L256 192L256 256L237.3 256C228.8 256 220.7 259.4 214.7 265.4L192 288L96 288C78.3 288 64 302.3 64 320L64 384C64 401.7 78.3 416 96 416L196.1 416C216.3 445 250 464 288 464C326 464 359.7 445 379.9 416L416 416C433.7 416 448 430.3 448 448C448 465.7 462.3 480 480 480L544 480C561.7 480 576 465.7 576 448C576 359.6 504.4 288 416 288L384 288L361.4 265.4C355.4 259.4 347.3 256 338.8 256L320.1 256L320.1 192L416.1 192C433.8 192 448.1 177.7 448.1 160C448.1 142.3 433.8 128 416.1 128L320.1 128C320.1 110.3 305.8 96 288.1 96zM500.8 519.4L482.6 561.8C480.8 565.9 479.9 570.4 479.9 574.9L479.9 576.1C479.9 593.8 494.2 608.1 511.9 608.1C529.6 608.1 543.9 593.8 543.9 576.1L543.9 574.9C543.9 570.4 543 566 541.2 561.8L523 519.4C521.1 514.9 516.7 512 511.8 512C506.9 512 502.6 514.9 500.6 519.4z',
    toilets: 'M80 112C80 85.5 101.5 64 128 64C154.5 64 176 85.5 176 112C176 138.5 154.5 160 128 160C101.5 160 80 138.5 80 112zM120 416L120 544C120 561.7 105.7 576 88 576C70.3 576 56 561.7 56 544L56 389.2C47.9 398.4 34.9 402.4 22.5 398.6C5.6 393.3-3.8 375.4 1.5 358.5L31.2 263.3C44.4 220.9 83.6 192 128 192C172.4 192 211.6 220.9 224.8 263.2L254.5 358.4C259.8 375.3 250.4 393.2 233.5 398.5C221.1 402.4 208.1 398.3 200 389.1L200 544C200 561.7 185.7 576 168 576C150.3 576 136 561.7 136 544L136 416L120 416zM320 64C333.3 64 344 74.7 344 88L344 552C344 565.3 333.3 576 320 576C306.7 576 296 565.3 296 552L296 88C296 74.7 306.7 64 320 64zM464 112C464 85.5 485.5 64 512 64C538.5 64 560 85.5 560 112C560 138.5 538.5 160 512 160C485.5 160 464 138.5 464 112zM440 544L440 448L422.2 448C411.3 448 403.6 437.3 407 426.9L416 400C412.8 400 409.6 399.5 406.5 398.5C389.6 393.2 380.2 375.3 385.5 358.4L415.2 263.2C428.4 220.9 467.6 192 512 192C556.4 192 595.6 220.9 608.8 263.2L638.5 358.4C643.8 375.3 634.4 393.2 617.5 398.5C614.3 399.5 611.1 400 608 400L617 426.9C620.5 437.3 612.7 448 601.8 448L584 448L584 544C584 561.7 569.7 576 552 576C534.3 576 520 561.7 520 544L520 448L504 448L504 544C504 561.7 489.7 576 472 576C454.3 576 440 561.7 440 544z'
  };
  const amenities = {
    bicycle_repair_station: { option: 'repair', label: 'Bike repair stations', singular: 'Bike repair station' },
    drinking_water: { option: 'water', label: 'Drinking water', singular: 'Drinking water' },
    toilets: { option: 'washrooms', label: 'Washrooms', singular: 'Washroom' }
  };

  function icon(kind) {
    return `<svg class="bike-point-glyph" width="14" height="14" viewBox="0 0 640 640" aria-hidden="true"><path fill="currentColor" d="${icons[kind]}"/></svg>`;
  }

  function parkingClusterIcon(count) {
    return `${icon('parking')}<span class="bike-cluster-count" aria-hidden="true">${count}</span>`;
  }

  function sample(style) {
    const stroke = (colour, width) => `<path d="M6 8h42" stroke="${colour}" stroke-width="${width}" stroke-linecap="${style.cap || 'round'}"${style.dash ? ` stroke-dasharray="${style.dash}"` : ''}${style.opacity === undefined ? '' : ` stroke-opacity="${style.opacity}"`}/>`;
    return `<svg width="54" height="16" viewBox="0 0 54 16" aria-hidden="true">${style.casing ? stroke(style.casing, style.width + 2) : ''}${stroke(style.colour, style.width)}</svg>`;
  }

  const key = $('map-key');
  const keyList = $('key-symbols');
  const keyPlaces = $('key-places');
  const narrowKey = matchMedia('(max-width: 640px)').matches;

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
  const trails = document.createElement('details');
  trails.className = 'bike-key-section';
  trails.open = !narrowKey;
  trails.innerHTML = `<summary>${sample(lines.paved)}Trail surfaces</summary><ul></ul>`;
  keyItem('', '').replaceChildren(trails);
  const surfaces = trails.querySelector('ul');
  keyItem('Paved', sample(lines.paved), surfaces);
  keyItem('Unpaved', sample(lines.unpaved), surfaces);
  keyItem('Signed Bike Route', sample(lines.route));
  keyItem('Connection', sample(lines.connection));
  const boundaryKey = keyItem('City boundary', sample(CityBoundary.paint));
  boundaryKey.hidden = true;
  $('key-amenities').open = !narrowKey;
  function keyLayer(kind, label, layer, checked = true) {
    const isParking = kind === 'parking';
    const row = keyItem('', '', isParking ? keyPlaces : $('key-amenity-controls')).firstElementChild;
    const control = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    control.append(input);
    control.insertAdjacentHTML('beforeend', icon(kind));
    if (isParking) control.insertAdjacentHTML('beforeend', `<span class="bike-key-cluster" aria-hidden="true">${parkingClusterIcon(3)}</span>`);
    control.append(document.createTextNode(label));
    row.append(control);
    if (input.checked) layer.addTo(map);
    input.addEventListener('change', () => input.checked ? layer.addTo(map) : layer.remove());
  }
  const legend = params.get('legend');
  key.hidden = legend === '0';
  key.open = legend === 'open' || (legend !== 'closed' && !compact && !narrowKey);
  const keyBody = key.querySelector('.bike-key-body');
  const keyContent = $('key-items');
  const keyScroll = key.querySelector('.bike-key-scroll');
  function updateScrollHint() {
    keyScroll.hidden = !key.open || keyContent.getBoundingClientRect().bottom <= keyBody.getBoundingClientRect().bottom + 1;
  }
  key.addEventListener('toggle', updateScrollHint);
  keyBody.addEventListener('scroll', updateScrollHint);
  const keyObserver = new ResizeObserver(updateScrollHint);
  keyObserver.observe(keyBody);
  keyObserver.observe(keyContent);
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

  const street = MapBasics.streetLayer();
  const bmPane = map.createPane('bikeBasemap');
  bmPane.style.zIndex = 200;
  bmPane.setAttribute('aria-hidden', 'true');
  const labelPane = map.createPane('bikeLabels');
  labelPane.style.zIndex = 415;
  labelPane.style.pointerEvents = 'none';
  labelPane.setAttribute('aria-hidden', 'true');
  let cycleBase;
  let labels;
  let gl;
  function fallBack() {
    if (gl && map.hasLayer(cycleBase)) cycleBase.remove();
    if (gl && map.hasLayer(labels)) labels.remove();
    if (navigator.onLine) {
      if (!map.hasLayer(street)) {
        status('basemap');
        street.addTo(map);
      }
    } else {
      street.remove();
      status('basemap', 'Basemap unavailable offline. Available layers are still shown.');
    }
  }
  street.on('tileerror', () => status('basemap', 'Some street map tiles are unavailable.'));
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution(attribution);
  addMapControls(map);
  setInitialView();
  window.bindMapSwitcher(map, $('map-switcher'), framed);
  const autoSave = !compact && !framed && !navigator.connection?.saveData;
  function startBasemap() {
    const style = bikeStyle(BikeBasemap.url);
    style.layers = style.layers.filter(layer =>
      !/-bike-|^poi-|^path-name$|-dismount$/.test(layer.id));
    // Keep paths as neutral geographic context, not as a second cycling overlay.
    for (const layer of style.layers.filter(layer => layer.id.endsWith('-foot'))) {
      layer.filter = layer.filter[1];
    }
    // Street and place names render in a second, transparent map above the
    // cycling overlays, so signed-route dots never cover them.
    const labelStyle = { ...style, layers: style.layers.filter(layer => layer.type === 'symbol') };
    style.layers = style.layers.filter(layer => layer.type !== 'symbol');
    try {
      // tests/style-validation.spec.js validates both styles, so MapLibre doesn't need to.
      cycleBase = L.maplibreGL({ style, pane: 'bikeBasemap', attributionControl: false, validateStyle: false });
      cycleBase.addTo(map);
      labels = L.maplibreGL({ style: labelStyle, pane: 'bikeLabels', attributionControl: false, validateStyle: false });
      labels.addTo(map);
      gl = cycleBase.getMaplibreMap();
    } catch (error) {
      console.warn('Cycling basemap unavailable:', error);
      for (const [layer, pane] of [[cycleBase, bmPane], [labels, labelPane]]) {
        if (!layer || !map.hasLayer(layer)) continue;
        // Unregister the Leaflet handlers without calling the adapter's WebGL teardown.
        if (!layer.getMaplibreMap()) layer.onRemove = () => pane.replaceChildren();
        layer.remove();
      }
      gl = undefined;
      fallBack();
    }
    if (gl) {
      for (const glMap of [gl, labels.getMaplibreMap()]) {
        glMap.getCanvas().tabIndex = -1;
        glMap.on('error', ({ sourceId }) => { if (sourceId === 'guelph') fallBack(); });
      }
    }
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
  }
  // MapLibre loads after the map and its layers are under way, so the cycling
  // layers and parking don't wait for it. An old cached page has already loaded it.
  const loadScript = src => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.append(script);
  });
  (window.BikeBasemap ? [] : ['/vendor/maplibre-gl/maplibre-gl.js', '/vendor/maplibre-gl-leaflet/leaflet-maplibre-gl.js', '/js/basemap.js?root-paths=1'])
    .reduce((chain, src) => chain.then(() => loadScript(src)), Promise.resolve())
    .then(startBasemap)
    .catch(error => {
      console.warn('Cycling basemap unavailable:', error);
      fallBack();
    });
  if (!framed && !compact && navigator.serviceWorker) {
    // Wait for load, which follows the MapLibre chain, so the worker's precache doesn't compete with it.
    const registerWorker = () => navigator.serviceWorker.register('/sw.js')
      .catch(error => console.warn('Offline app unavailable:', error));
    if (document.readyState === 'complete') registerWorker();
    else window.addEventListener('load', registerWorker, { once: true });
  }

  function popup(marker, title, properties, kind) {
    const content = document.createElement('div');
    const heading = document.createElement('strong');
    heading.textContent = title;
    heading.tabIndex = -1;
    content.append(heading);
    if (kind === 'parking') {
      const link = document.createElement('a');
      // The parking map opens centred on this rack at zoom 18, or the
      // current zoom if closer, with none of the bike map's options or filters.
      const href = () => '/parking/#' + Math.max(18, map.getZoom()) + '/' +
        marker.getLatLng().lat.toFixed(5) + '/' + marker.getLatLng().lng.toFixed(5);
      link.href = href();
      link.textContent = 'Details on the parking map';
      marker.on('popupopen', () => { link.href = href(); });
      content.append(document.createElement('br'), link);
    } else {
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

  const NamedIcon = MapBasics.LabelledIcon;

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

  const clusterPane = map.createPane('bikeParkingClusters');
  function updateOverviewMarkers() {
    const overview = map.getZoom() <= overviewMaxZoom;
    clusterPane.style.zIndex = overview ? 610 : 600;
    map.getContainer().classList.toggle('bike-overview', overview);
  }
  map.on('zoomend', updateOverviewMarkers);
  updateOverviewMarkers();

  const clusterLabel = cluster => `Zoom to ${cluster.getChildCount()} bike parking locations`;
  const parking = L.markerClusterGroup({
    clusterPane: 'bikeParkingClusters',
    animate: false, showCoverageOnHover: false,
    maxClusterRadius: zoom => zoom <= 12 ? 85 : zoom === 13 ? 72 : zoom === 14 ? 52 : 18,
    clusterLabel,
    iconCreateFunction(cluster) {
      return new NamedIcon({
        className: 'bike-cluster', label: clusterLabel(cluster),
        html: parkingClusterIcon(cluster.getChildCount()), iconSize: [34, 34]
      });
    }
  });
  keyLayer('parking', 'Bike parking', parking);
  const amenityLayers = {};
  for (const [kind, { option, label }] of Object.entries(amenities)) {
    const layer = amenityLayers[kind] = L.layerGroup();
    keyLayer(kind, label, layer, params.get(option) !== '0');
  }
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
  function shifted(coords, side, trim = []) {
    const gap = map.getZoom() >= 16 ? 5 : 3;
    const distance = (side === 'left' ? -1 : 1) * gap;
    const pixels = coords.map(c => map.project(L.GeoJSON.coordsToLatLng(c)));
    function normal(a, b) {
      const d = b.subtract(a);
      const length = Math.hypot(d.x, d.y);
      return length ? L.point(-d.y / length, d.x / length) : L.point(0, 0);
    }
    let points = pixels.map((p, i) => {
      const before = i && normal(pixels[i - 1], p);
      const after = i < pixels.length - 1 && normal(p, pixels[i + 1]);
      const n = before && after ? before.add(after).divideBy(Math.max(0.5, 1 + before.x * after.x + before.y * after.y)) : before || after;
      return n ? p.add(n.multiplyBy(distance)) : p;
    });
    // End where the round cap meets the crossing street's nearest line, with half
    // a pixel of overlap so anti-aliasing leaves no hairline between them.
    for (const [end, crossings] of (trim || []).entries()) {
      if (!crossings) continue;
      if (end) points.reverse();
      for (const crossing of crossings) {
        points = shorten(points, pixels[end ? pixels.length - 1 : 0], map.project(L.GeoJSON.coordsToLatLng(crossing.toward)),
          (crossing.sided ? gap : 0) + crossing.reach - 0.5);
      }
      if (end) points.reverse();
    }
    return points.map(p => map.unproject(p));
  }
  // Drop the start of the line until it is `clearance` pixels from the crossing
  // centreline through `junction` and `toward`.
  function shorten(points, junction, toward, clearance) {
    const d = toward.subtract(junction);
    const length = Math.hypot(d.x, d.y);
    if (!length) return points;
    const far = points.at(-1).subtract(junction);
    const sign = Math.sign(far.x * d.y - far.y * d.x) || 1;
    const away = p => sign * ((p.x - junction.x) * d.y - (p.y - junction.y) * d.x) / length;
    for (let i = 0; i < points.length; i++) {
      const distance = away(points[i]);
      if (distance < clearance) continue;
      if (!i) return points;
      const previous = away(points[i - 1]);
      const t = (clearance - previous) / (distance - previous);
      return [points[i - 1].add(points[i].subtract(points[i - 1]).multiplyBy(t)), ...points.slice(i)];
    }
    // Too short to clear the crossing street: leave it as drawn.
    return points;
  }

  // Side lanes follow the street centreline, so a street that ends at a junction
  // would run its side lines into the middle of the crossing street. Trim those
  // ends unless the line carries straight on along another way.
  function junctionEnds(segments) {
    const key = point => point.join();
    const vertices = new Map();
    for (const segment of segments) {
      segment.coords.forEach((point, index) => {
        if (!vertices.has(key(point))) vertices.set(key(point), []);
        vertices.get(key(point)).push({ segment, index });
      });
    }
    const heading = (from, to) => {
      const x = (to[0] - from[0]) * Math.cos(from[1] * Math.PI / 180);
      const y = to[1] - from[1];
      const length = Math.hypot(x, y) || 1;
      return [x / length, y / length];
    };
    const parallel = (a, b) => Math.abs(a[0] * b[0] + a[1] * b[1]) > 0.8;
    const half = ({ paint }) => paint.width / 2;
    for (const segment of segments) {
      if (!segment.side) continue;
      const coords = segment.coords;
      segment.trim = [0, coords.length - 1].map(end => {
        const own = heading(coords[end], coords[end ? end - 1 : 1]);
        const crossing = [];
        let passesThrough = false;
        const ways = new Set();
        for (const { segment: other, index } of vertices.get(key(coords[end]))) {
          if (other.way === segment.way) continue;
          const last = other.coords.length - 1;
          const along = heading(other.coords[index], other.coords[index < last ? index + 1 : index - 1]);
          if (!parallel(own, along)) {
            const toward = other.coords[index < last ? index + 1 : index - 1];
            crossing.push({ sided: Boolean(other.side), reach: half(other) + half(segment), toward });
          } else if (index === 0 || index === last) return null;
          if (index !== 0 && index !== last) passesThrough = true;
          ways.add(other.way);
        }
        // A single way that only starts here carries the line on around a bend.
        return (passesThrough || ways.size > 1) && crossing.length ? crossing : null;
      });
    }
    return segments;
  }

  function line(coords, paint, side, pane, trim) {
    const offset = side === 'left' || side === 'right';
    const latlngs = offset ? shifted(coords, side, trim) : coords.map(L.GeoJSON.coordsToLatLng);
    const options = { pane, interactive: false, dashArray: paint.dash, color: paint.colour, weight: paint.width, lineCap: paint.cap || 'round', className: paint.className };
    const strokes = [];
    if (paint.casing) {
      const className = paint.className && `${paint.className}-casing`;
      strokes.push(L.polyline(latlngs, { ...options, color: paint.casing, weight: paint.width + 2, className }));
    }
    strokes.push(L.polyline(latlngs, options));
    if (offset) offsets.push({ coords, side, trim, strokes });
    return strokes;
  }
  // Add every casing before any coloured stroke, so a neighbouring line's casing
  // never paints a white seam across a continuous path.
  function addLayer(drawn) {
    for (const strokes of drawn) if (strokes.length > 1) strokes[0].addTo(map);
    for (const strokes of drawn) strokes.at(-1).addTo(map);
  }

  map.createPane('signedRoutes');
  map.createPane('connections');
  // Each OSM way is its own feature, and a dashed line restarts its pattern at
  // every start, so route dots bunch up where ways meet. Joining ways that share
  // an end keeps the dot spacing even through junctions.
  function joinSegments(segments) {
    const key = point => point.join();
    const ends = new Map();
    for (const segment of segments) {
      for (const point of [segment[0], segment[segment.length - 1]]) {
        if (!ends.has(key(point))) ends.set(key(point), []);
        ends.get(key(point)).push(segment);
      }
    }
    const remaining = new Set(segments);
    const joined = [];
    for (const start of segments) {
      if (!remaining.delete(start)) continue;
      let chain = start;
      for (let pass = 0; pass < 2; pass++) {
        for (;;) {
          const end = chain[chain.length - 1];
          const next = ends.get(key(end)).find(segment => remaining.has(segment));
          if (!next) break;
          remaining.delete(next);
          const oriented = key(next[0]) === key(end) ? next : [...next].reverse();
          chain = chain.concat(oriented.slice(1));
        }
        chain = [...chain].reverse();
      }
      joined.push(chain);
    }
    return joined;
  }

  function drawLines(features, routes = false) {
    if (routes) {
      const segments = features.flatMap(({ geometry }) => geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates);
      addLayer(joinSegments(segments).map(coords => line(coords, lines.route, undefined, 'signedRoutes')));
      return;
    }
    // Later lines draw on top: Bike Path/Shared Path, then painted lane, then trail.
    const rank = { trail: 1, 'painted-lane': 2, 'bike-path': 3 };
    const segments = features.flatMap(({ geometry, properties: p }) =>
      (geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates)
        .map(coords => ({
          coords, side: p.side, way: p.osm, properties: p,
          paint: p.category === 'trail' ? (lines[p.surface] || lines.unpaved) : lines[p.category]
        })));
    junctionEnds(segments).sort((a, b) => (rank[a.properties.category] || 0) - (rank[b.properties.category] || 0));
    const layers = new Map();
    for (const { coords, side, trim, paint, properties: p } of segments) {
      const layer = rank[p.category] || 0;
      if (!layers.has(layer)) layers.set(layer, []);
      layers.get(layer).push(line(coords, paint, side, p.category === 'connection' ? 'connections' : 'overlayPane', trim));
    }
    for (const drawn of layers.values()) addLayer(drawn);
  }
  map.on('zoomend', () => {
    for (const { coords, side, trim, strokes } of offsets) {
      const latlngs = shifted(coords, side, trim);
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
  load(CityBoundary.file, 'City boundary', features => {
    CityBoundary.add(map, features, show => { boundaryKey.hidden = !show; });
  });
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
