let leafletPromise = null;

/** Lazily load Leaflet CSS + JS without ever blocking initial app startup. */
function ensureLeafletLoaded() {
  if (typeof window.L !== 'undefined') return Promise.resolve(true);
  if (leafletPromise) return leafletPromise;

  leafletPromise = new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 5000);

    if (!document.querySelector('link[data-leaflet]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      link.setAttribute('data-leaflet', '1');
      document.head.appendChild(link);
    }

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.onload = () => {
      clearTimeout(timer);
      resolve(typeof window.L !== 'undefined');
    };
    script.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return leafletPromise;
}

/**
 * Interactive Leaflet map picker with radius circle and offline fallback.
 * Calls onChange({ lat, lng }) whenever the user taps the map or drags the pin.
 */
export function mountMapPicker(containerEl, { lat, lng, radiusM, onChange }) {
  if (!containerEl) return null;

  let destroyed = false;
  let currentLat = lat;
  let currentLng = lng;
  let currentRadius = radiusM;
  let map = null;
  let marker = null;
  let circle = null;

  function renderFallback(statusNote) {
    if (destroyed) return;
    containerEl.innerHTML = `
      <div class="map-fallback">
        <div style="font-weight:700; color:var(--text-sage);">Точка выбрана</div>
        <div class="subtle-note">Координаты: ${Number(currentLat).toFixed(5)}, ${Number(currentLng).toFixed(5)} · Радиус ${currentRadius >= 1000 ? `${currentRadius / 1000} км` : `${currentRadius} м`}</div>
        <div class="subtle-note" style="font-size:12px;">${statusNote}</div>
      </div>
    `;
  }

  function initLeaflet() {
    if (destroyed || typeof window.L === 'undefined') return;
    containerEl.innerHTML = '';
    map = window.L.map(containerEl, {
      zoomControl: true,
      attributionControl: false,
    }).setView([currentLat, currentLng], currentRadius >= 1000 ? 14 : 15);

    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    marker = window.L.marker([currentLat, currentLng], { draggable: true }).addTo(map);
    circle = window.L.circle([currentLat, currentLng], {
      radius: currentRadius,
      color: '#2E7D5B',
      fillColor: '#2E7D5B',
      fillOpacity: 0.14,
      weight: 2,
    }).addTo(map);

    function emit(nextLat, nextLng) {
      currentLat = nextLat;
      currentLng = nextLng;
      marker.setLatLng([nextLat, nextLng]);
      circle.setLatLng([nextLat, nextLng]);
      if (onChange) onChange({ lat: nextLat, lng: nextLng });
    }

    map.on('click', (e) => emit(e.latlng.lat, e.latlng.lng));
    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      emit(pos.lat, pos.lng);
    });

    setTimeout(() => map?.invalidateSize(), 80);
  }

  if (typeof window.L !== 'undefined') {
    initLeaflet();
  } else {
    renderFallback('Загружаем карту... Можно сразу нажать «По GPS».');
    ensureLeafletLoaded().then((ok) => {
      if (destroyed) return;
      if (ok) {
        initLeaflet();
      } else {
        renderFallback('Карта офлайн — используйте кнопку «По GPS» или выберите район ниже.');
      }
    });
  }

  return {
    update({ lat: nextLat, lng: nextLng, radiusM: nextRadius }) {
      if (typeof nextLat === 'number') currentLat = nextLat;
      if (typeof nextLng === 'number') currentLng = nextLng;
      if (typeof nextRadius === 'number') currentRadius = nextRadius;

      if (map && marker && circle) {
        marker.setLatLng([currentLat, currentLng]);
        circle.setLatLng([currentLat, currentLng]);
        circle.setRadius(currentRadius);
        map.setView([currentLat, currentLng], currentRadius >= 1000 ? 14 : 15);
      } else {
        renderFallback('Координаты обновлены.');
      }
    },
    destroy() {
      destroyed = true;
      if (map) {
        map.remove();
        map = null;
      }
    },
  };
}
