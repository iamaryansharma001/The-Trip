/**
 * Map & Place Search powered by Leaflet + OpenStreetMap + Nominatim.
 * 100% free: no API key and no billing account required.
 */

const LEAFLET_CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';

let leafletLoadPromise = null;
let mapInstance = null;
let markersLayer = null;

function ensureLeafletLoaded() {
  if (window.L) return Promise.resolve(window.L);
  if (leafletLoadPromise) return leafletLoadPromise;

  leafletLoadPromise = new Promise((resolve, reject) => {
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = LEAFLET_CSS;
      document.head.appendChild(link);
    }

    const script = document.createElement('script');
    script.src = LEAFLET_JS;
    script.async = true;
    script.onload = () => resolve(window.L);
    script.onerror = () => reject(new Error('Failed to load Leaflet map library.'));
    document.head.appendChild(script);
  });

  return leafletLoadPromise;
}

export async function initMap(containerEl, places = []) {
  const placeholder = document.getElementById('map-placeholder');

  try {
    const L = await ensureLeafletLoaded();

    if (placeholder) {
      placeholder.remove();
    }

    const first = places.find((p) => p.latitude != null && p.longitude != null);
    const center = first
      ? [Number(first.latitude), Number(first.longitude)]
      : [15.4909, 73.8278]; // Default center (Goa)

    if (!mapInstance) {
      mapInstance = L.map(containerEl).setView(center, first ? 12 : 10);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(mapInstance);

      markersLayer = L.layerGroup().addTo(mapInstance);
    }

    updateMapMarkers(places);
    return mapInstance;
  } catch (err) {
    if (placeholder) {
      placeholder.innerHTML = `<p>Could not load map: ${err.message}</p>`;
    }
    return null;
  }
}

export function updateMapMarkers(places = []) {
  if (!mapInstance || !markersLayer || !window.L) return;
  const L = window.L;

  markersLayer.clearLayers();
  const bounds = [];

  places.forEach((place) => {
    if (place.latitude == null || place.longitude == null) return;
    const lat = Number(place.latitude);
    const lng = Number(place.longitude);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return;

    const popup = `<strong>${escapePopup(place.name)}</strong>${
      place.address ? `<br>${escapePopup(place.address)}` : ''
    }${place.rating ? `<br>★ ${escapePopup(place.rating)}` : ''}`;

    L.marker([lat, lng]).bindPopup(popup).addTo(markersLayer);
    bounds.push([lat, lng]);
  });

  if (bounds.length === 1) {
    mapInstance.setView(bounds[0], 14);
  } else if (bounds.length > 1) {
    mapInstance.fitBounds(bounds, { padding: [30, 30] });
  }
}

export async function searchPlaces(query) {
  const q = query.trim();
  if (!q) return [];

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&q=${encodeURIComponent(
    q
  )}`;

  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`OpenStreetMap search failed (${response.status}).`);
  }

  const data = await response.json();
  return data.map((item) => ({
    google_place_id: `osm-${item.osm_type}-${item.osm_id}`,
    name: item.name || item.display_name.split(',')[0],
    address: item.display_name,
    latitude: item.lat ? Number(item.lat) : null,
    longitude: item.lon ? Number(item.lon) : null,
    rating: null,
  }));
}

function escapePopup(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
