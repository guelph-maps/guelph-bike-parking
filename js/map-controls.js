(function () {
  'use strict';

  function addButton(map, className, activate) {
    const container = L.DomUtil.create('div', 'leaflet-bar');
    const button = L.DomUtil.create('a', className, container);
    button.href = '#';
    button.setAttribute('role', 'button');
    L.DomEvent.on(button, 'click', event => {
      L.DomEvent.preventDefault(event);
      L.DomEvent.stopPropagation(event);
      activate();
    });
    L.DomEvent.on(button, 'keydown', event => {
      if (event.key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      button.click();
    });
    const control = L.control({ position: 'bottomright' });
    control.onAdd = () => container;
    control.addTo(map);
    return button;
  }

  function label(button, title) {
    button.title = title;
    button.setAttribute('aria-label', title);
  }

  function addLocate(map) {
    let you = null;
    const button = addButton(map, 'map-locate', () => {
      button.classList.add('is-busy');
      map.locate({ setView: true, maxZoom: 17, enableHighAccuracy: true });
    });
    label(button, 'Show my location');
    button.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="3.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
    map.on('locationfound', event => {
      button.classList.remove('is-busy');
      if (you) map.removeLayer(you);
      you = L.layerGroup([
        L.circle(event.latlng, { radius: event.accuracy, weight: 1, color: '#2563eb', fillOpacity: 0.08, interactive: false }),
        L.circleMarker(event.latlng, { radius: 7, weight: 3, color: '#fff', fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('You are here')
      ]).addTo(map);
    });
    map.on('locationerror', () => {
      button.classList.remove('is-busy');
      window.alert('Your location is not available. Check that location access is allowed for this page.');
    });
  }

  function addFullscreen(map) {
    const root = document.documentElement;
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    // Hide where unsupported or blocked by the iframe's permissions.
    if (!request || !(document.fullscreenEnabled || document.webkitFullscreenEnabled)) return;
    const current = () => document.fullscreenElement || document.webkitFullscreenElement;
    const button = addButton(map, 'map-fullscreen', () => {
      if (current()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else request.call(root);
    });
    const sync = () => {
      const on = !!current();
      label(button, on ? 'Exit full screen' : 'Full screen');
      button.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="' +
        (on ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5') +
        '" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      map.invalidateSize();
    };
    sync();
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
  }

  const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
  const maxZoom = 19;

  // Settings both map pages share so their extent, zoom range, and street map stay in step.
  window.MapBasics = {
    cityBounds: [[43.505, -80.300], [43.585, -80.185]],
    minZoom: 11.5,
    maxZoom,
    zoomSnap: 0.5,
    attribution,
    streetLayer: () => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom, crossOrigin: 'anonymous', attribution
    }),
    // A marker icon that screen readers announce by its label.
    LabelledIcon: L.DivIcon.extend({
      createIcon(oldIcon) {
        const el = L.DivIcon.prototype.createIcon.call(this, oldIcon);
        el.setAttribute('aria-label', this.options.label);
        return el;
      }
    })
  };

  window.addMapControls = function (map) {
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    addLocate(map);
    addFullscreen(map);
  };
})();
