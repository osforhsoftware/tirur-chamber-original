import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DEFAULT_CITY_COORDS, parseLocationInput, searchPlaces } from '../lib/shopMedia';

const PIN_ICON = L.divIcon({
  className: 'biz-map-pin-wrapper',
  html: `<div class="biz-map-pin" aria-hidden="true">
    <svg viewBox="0 0 28 38" width="28" height="38" xmlns="http://www.w3.org/2000/svg">
      <path d="M14 1C6.82 1 1 6.82 1 14c0 9.6 11.4 21.6 12.2 22.4a1.1 1.1 0 0 0 1.6 0C15.6 35.6 27 23.6 27 14 27 6.82 21.18 1 14 1Z" fill="#464877" stroke="#ffffff" stroke-width="2"/>
      <circle cx="14" cy="14" r="5" fill="#ffffff"/>
    </svg>
  </div>`,
  iconSize: [28, 38],
  iconAnchor: [14, 37],
});

export default function InlineLocationMap({
  coordinates,
  accuracy,
  onSelectLocation,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const circleRef = useRef(null);
  const onSelectRef = useRef(onSelectLocation);
  onSelectRef.current = onSelectLocation;

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState([]);
  const [searchMessage, setSearchMessage] = useState('');

  // Initialize Leaflet map once when mounted
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return undefined;

    const startLat = coordinates?.lat ?? DEFAULT_CITY_COORDS.lat;
    const startLng = coordinates?.lng ?? DEFAULT_CITY_COORDS.lng;
    const startZoom = coordinates ? 16 : 13;

    const map = L.map(mapContainerRef.current, {
      center: [startLat, startLng],
      zoom: startZoom,
      scrollWheelZoom: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([startLat, startLng], {
      draggable: true,
      icon: PIN_ICON,
      autoPan: true,
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onSelectRef.current(
        Number(pos.lat.toFixed(6)),
        Number(pos.lng.toFixed(6)),
        { source: 'map' }
      );
    });

    map.on('click', (evt) => {
      const { lat, lng } = evt.latlng;
      marker.setLatLng([lat, lng]);
      onSelectRef.current(
        Number(lat.toFixed(6)),
        Number(lng.toFixed(6)),
        { source: 'map' }
      );
    });

    mapRef.current = map;
    markerRef.current = marker;

    // Ensure tiles size correctly after inline expand animation/layout
    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync pin position & accuracy ring whenever coordinates or accuracy change externally
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;

    const lat = coordinates?.lat ?? DEFAULT_CITY_COORDS.lat;
    const lng = coordinates?.lng ?? DEFAULT_CITY_COORDS.lng;
    const current = marker.getLatLng();
    const moved = Math.abs(current.lat - lat) > 0.000005 || Math.abs(current.lng - lng) > 0.000005;

    if (moved) {
      marker.setLatLng([lat, lng]);
      const targetZoom = coordinates ? Math.max(map.getZoom(), 16) : 13;
      map.setView([lat, lng], targetZoom, { animate: true });
    }

    if (circleRef.current) {
      circleRef.current.remove();
      circleRef.current = null;
    }

    if (coordinates && Number.isFinite(accuracy) && accuracy > 0) {
      circleRef.current = L.circle([lat, lng], {
        radius: Math.min(accuracy, 2000),
        color: '#6366a8',
        fillColor: '#7c7ebd',
        fillOpacity: 0.12,
        weight: 1.5,
      }).addTo(map);
    }
  }, [coordinates, accuracy]);

  const handleSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setSearchMessage('');
      return;
    }

    setSearchMessage('');
    setResults([]);

    // Check for raw coordinates or Google Maps URL first
    const parsed = parseLocationInput(trimmed);
    if (parsed?.type === 'coords') {
      onSelectLocation(parsed.lat, parsed.lng, { source: 'paste' });
      if (mapRef.current && markerRef.current) {
        markerRef.current.setLatLng([parsed.lat, parsed.lng]);
        mapRef.current.setView([parsed.lat, parsed.lng], 17, { animate: true });
      }
      setSearchMessage(`Pin moved to ${parsed.lat}, ${parsed.lng}`);
      return;
    }

    if (parsed?.type === 'short_url') {
      setSearchMessage('Shortened Google Maps links hide coordinates. Open the link, copy the full browser URL (or "lat, lng"), or search the place name here.');
      return;
    }

    setSearching(true);
    try {
      const matches = await searchPlaces(trimmed);
      if (matches.length === 0) {
        setSearchMessage('No matching place found. Try a nearby street, landmark, or paste "lat, lng".');
      } else {
        setResults(matches);
      }
    } finally {
      setSearching(false);
    }
  };

  const handlePickResult = (item) => {
    setResults([]);
    setSearchMessage('');
    setQuery(item.shortLabel || item.label);
    onSelectLocation(item.lat, item.lng, { source: 'search', label: item.shortLabel || item.label });
    if (mapRef.current && markerRef.current) {
      markerRef.current.setLatLng([item.lat, item.lng]);
      mapRef.current.setView([item.lat, item.lng], 17, { animate: true });
    }
  };

  return (
    <div className="biz-map-panel">
      <div className="biz-map-search-row">
        <input
          type="text"
          className="form-control biz-map-search-input"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (searchMessage) setSearchMessage('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSearch();
            }
          }}
          placeholder='Search place/street, paste Google Maps link, or "10.9167, 75.9245"'
          aria-label="Search place, paste Google Maps URL, or enter coordinates"
        />
        <button
          type="button"
          className="btn btn-outline btn-sm biz-map-search-btn"
          onClick={handleSearch}
          disabled={searching}
        >
          {searching ? 'Finding…' : 'Find'}
        </button>
      </div>

      {searchMessage && (
        <p className="biz-map-search-msg" role="status">{searchMessage}</p>
      )}

      {results.length > 0 && (
        <ul className="biz-map-results" role="listbox" aria-label="Search results">
          {results.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="biz-map-result-item"
                onClick={() => handlePickResult(item)}
              >
                <span className="biz-map-result-pin" aria-hidden="true">📍</span>
                <span>{item.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div
        ref={mapContainerRef}
        className="biz-map-canvas"
        role="application"
        aria-label="Interactive shop location map"
      />

      <p className="biz-map-hint">
        Drag the pin or click anywhere on the map to set your exact shop location.
      </p>
    </div>
  );
}
