(function () {
  'use strict';

  const maxZoom = 14;
  const paint = { colour: '#0f766e', width: 2.5, dash: '8 6', opacity: 0.7 };
  const file = 'guelph-boundary';

  function add(map, geojson, onVisibility = () => {}) {
    map.createPane('cityBoundary').style.zIndex = 390;
    const outline = L.geoJSON(geojson, {
      pane: 'cityBoundary',
      interactive: false,
      style: {
        color: paint.colour, weight: paint.width, dashArray: paint.dash,
        opacity: paint.opacity, fill: false
      }
    });
    // Keep the toggle's selection separate from the outline's zoom visibility.
    const layer = L.layerGroup([], { maxZoom }).addTo(map);
    function syncZoom() {
      const show = map.getZoom() <= maxZoom;
      if (show) layer.addLayer(outline);
      else layer.removeLayer(outline);
      onVisibility(show);
    }
    map.on('zoomend', syncZoom);
    syncZoom();
    return layer;
  }

  window.CityBoundary = { file, paint, add };
})();
