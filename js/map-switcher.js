(function () {
  'use strict';

  window.bindMapSwitcher = function (map, nav, inFrame) {
    if (!nav) return;
    nav.hidden = inFrame;
    if (inFrame) return;

    function updateLinks() {
      var centre = map.getCenter();
      var view = '#' + map.getZoom() + '/' + centre.lat.toFixed(5) + '/' + centre.lng.toFixed(5);
      nav.querySelector('[data-map-target="bike"]').href = '/map/' + view;
      nav.querySelector('[data-map-target="parking"]').href = '/parking/' + view;
    }

    updateLinks();
    map.on('moveend', updateLinks);
  };
})();
