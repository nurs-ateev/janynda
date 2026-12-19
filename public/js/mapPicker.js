import { esc } from './state.js';

/**
 * Interactive Leaflet map picker with radius circle and offline fallback.
 * Calls onChange({ lat, lng }) whenever the user taps the map or drags the pin.
 */
export function mountMapPicker(containerEl, { lat, lng, radiusM, onChange }) {
  if (!containerEl) return null;

  if (typeof window.L === 'undefined') {
    containerEl.innerHTML = `
      <div class="map-fallback">
        <div style="font-weight:700; color:var(--text-sage);">Точка выбрана</div>
        <div class="subtle-note">Координаты: ${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)} · Радиус ${radiusM >= 1000 ? `${radiusM / 1000} км` : `${radiusM} м`}</div>
        <div class="subtle-note" style="font-size:12px;">Для отображения карты подключите интернет или нажмите «Определить по GPS».</div>
      </div>
    `;
    return {
      update({ lat: nextLat, lng: nextLng, radiusM: nextR }) {
        mountMapPicker(containerEl, { lat: nextLat, lng: nextLng, radiusM: nextR, onChange });
      },
      destroy() {},
    };
  }

  containerEl.innerHTML = '';
  const map = window.L.map(containerEl, {
    zoomControl: true,
    attributionControl: false,
  }).setView([lat, lng], radiusM >= 1000 ? 14 : 15);

  window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
  }).addTo(map);

  const marker = window.L.marker([lat, lng], { draggable: true }).addTo(map);
  const circle = window.L.circle([lat, lng], {
    radius: radiusM,
    color: '#2E7D5B',
    fillColor: '#2E7D5B',
    fillOpacity: 0.14,
    weight: 2,
  }).addTo(map);

  function emit(nextLat, nextLng) {
    marker.setLatLng([nextLat, nextLng]);
    circle.setLatLng([nextLat, nextLng]);
    if (onChange) onChange({ lat: nextLat, lng: nextLng });
  }

  map.on('click', (e) => {
    emit(e.latlng.lat, e.latlng.lng);
  });

  marker.on('dragend', () => {
    const pos = marker.getLatLng();
    emit(pos.lat, pos.lng);
  });

  setTimeout(() => map.invalidateSize(), 80);

  return {
    update({ lat: nextLat, lng: nextLng, radiusM: nextRadius }) {
      const targetLat = typeof nextLat === 'number' ? nextLat : marker.getLatLng().lat;
      const targetLng = typeof nextLng === 'number' ? nextLng : marker.getLatLng().lng;
      marker.setLatLng([targetLat, targetLng]);
      circle.setLatLng([targetLat, targetLng]);
      if (typeof nextRadius === 'number') {
        circle.setRadius(nextRadius);
      }
      map.setView([targetLat, targetLng], nextRadius >= 1000 ? 14 : 15);
    },
    destroy() {
      map.remove();
    },
  };
}
