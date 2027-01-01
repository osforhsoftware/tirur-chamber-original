export const SHOP_CATEGORIES = [
  'Food & Dining', 'Fashion', 'Healthcare', 'Education', 'Electronics',
  'Hardware', 'Salon & Beauty', 'Automobile', 'Finance', 'Real Estate',
  'Travel', 'Grocery', 'Restaurant', 'Pharmacy', 'Other',
];

export const MAX_SHOPS_PER_OWNER = 20;
export const MAX_SHOP_IMAGES = 8;
export const DEFAULT_CITY_COORDS = { lat: 10.9167, lng: 75.9245 }; // Tirur, Kerala
const MAX_RAW_FILE_BYTES = 12 * 1024 * 1024;

function isValidLatLng(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/**
 * Parse raw "lat, lng" coordinates or a Google Maps URL into { lat, lng }.
 * Returns:
 * - { type: 'coords', lat, lng }
 * - { type: 'short_url' } if it's a shortened maps.app.goo.gl link without inline coordinates
 * - null if the input should be treated as a place/street search query
 */
export function parseLocationInput(rawInput) {
  const input = String(rawInput || '').trim();
  if (!input) return null;

  // 1. Raw "lat, lng" or "lat lng"
  const rawCoordMatch = input.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (rawCoordMatch) {
    const lat = Number(rawCoordMatch[1]);
    const lng = Number(rawCoordMatch[2]);
    if (isValidLatLng(lat, lng)) {
      return { type: 'coords', lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }

  // 2. Google Maps / URL patterns
  let decoded = input;
  try {
    decoded = decodeURIComponent(input);
  } catch {
    decoded = input;
  }

  // Prefer exact place pin (!3dLAT!4dLNG) over viewport center (@LAT,LNG)
  const bangPinMatch = decoded.match(/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
  if (bangPinMatch) {
    const lat = Number(bangPinMatch[1]);
    const lng = Number(bangPinMatch[2]);
    if (isValidLatLng(lat, lng)) {
      return { type: 'coords', lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }

  // Query param ?q=lat,lng or ?query=lat,lng or ?ll=lat,lng or ?center=lat,lng
  const queryCoordMatch = decoded.match(/[?&](?:q|query|ll|center|daddr|saddr)=(?:loc:)?(-?\d{1,2}(?:\.\d+)?)[,\s+]+(-?\d{1,3}(?:\.\d+)?)/i);
  if (queryCoordMatch) {
    const lat = Number(queryCoordMatch[1]);
    const lng = Number(queryCoordMatch[2]);
    if (isValidLatLng(lat, lng)) {
      return { type: 'coords', lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }

  // Viewport pattern /@lat,lng,zoom
  const atMatch = decoded.match(/@(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) {
      return { type: 'coords', lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }

  // Shortened Google Maps share links that hide coordinates behind a redirect
  if (/^https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/maps)\b/i.test(input)) {
    return { type: 'short_url' };
  }

  return null;
}

/**
 * Forward geocode a place or street query via OpenStreetMap Nominatim.
 */
export async function searchPlaces(query) {
  const q = String(query || '').trim();
  if (!q) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&addressdetails=1&limit=5&accept-language=en`,
      { signal: controller.signal, headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data
      .map((item) => {
        const lat = Number(item.lat);
        const lng = Number(item.lon);
        if (!isValidLatLng(lat, lng)) return null;
        return {
          id: String(item.place_id || `${lat},${lng}`),
          label: item.display_name || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          shortLabel: (item.display_name || '').split(',').slice(0, 3).map((s) => s.trim()).join(', '),
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
        };
      })
      .filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function dedupeParts(parts) {
  const seen = new Set();
  const result = [];
  for (const raw of parts) {
    const part = String(raw || '').trim();
    if (!part) continue;
    const key = part.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(part);
  }
  return result;
}

export async function reverseGeocode(lat, lng) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&addressdetails=1&accept-language=en`,
      { signal: controller.signal, headers: { Accept: 'application/json' } }
    ).finally(() => clearTimeout(timer));

    if (res.ok) {
      const data = await res.json();
      const addr = data?.address || {};
      const city = addr.city || addr.town || addr.municipality || addr.county || addr.state_district || '';
      const area = addr.suburb || addr.neighbourhood || addr.residential || addr.quarter || addr.village || addr.hamlet || addr.road || '';
      const landmark = addr.amenity || addr.shop || addr.building || addr.tourism || '';
      const postalMatch = String(addr.postcode || '').match(/\b(\d{6})\b/);
      const postal = postalMatch ? postalMatch[1] : '';
      const streetParts = dedupeParts([
        addr.house_number,
        addr.building,
        addr.road,
        addr.neighbourhood,
        addr.suburb || addr.village,
        city,
      ]);
      const addressLine = streetParts.join(', ') || (data?.display_name ? data.display_name.split(',').slice(0, 4).map((s) => s.trim()).join(', ') : '');
      const label = dedupeParts([area, city]).join(', ') || addressLine;
      return { address: addressLine, city, area, landmark, postal, label };
    }
  } catch {
    // Fallback below
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&localityLanguage=en`,
      { signal: controller.signal, headers: { Accept: 'application/json' } }
    ).finally(() => clearTimeout(timer));

    if (res.ok) {
      const data = await res.json();
      const city = data?.city || data?.locality || '';
      const area = data?.locality && data.locality !== city ? data.locality : '';
      const postalMatch = String(data?.postcode || '').match(/\b(\d{6})\b/);
      const postal = postalMatch ? postalMatch[1] : '';
      const addressLine = dedupeParts([area, city, data?.principalSubdivision]).join(', ');
      return { address: addressLine, city, area, landmark: '', postal, label: dedupeParts([area, city]).join(', ') };
    }
  } catch {
    // Coordinates remain saved even if reverse geocoding is offline
  }

  return null;
}

export function compressShopImage(file) {
  const validMime = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
    || /\.(jpe?g|png|webp)$/i.test(file.name || '');
  if (!validMime) {
    return Promise.reject(new Error(`"${file.name}" is not supported. Please upload JPG, PNG, or WebP images.`));
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    return Promise.reject(new Error(`"${file.name}" is larger than 12 MB. Please choose a smaller photo.`));
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxEdge = 1600;
      const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Unable to process image in this browser.'));
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const targetMaxBytes = 600 * 1024;
      let dataUrl = '';
      for (const quality of [0.84, 0.72, 0.6, 0.48]) {
        dataUrl = canvas.toDataURL('image/jpeg', quality);
        const approxBytes = Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
        if (approxBytes <= targetMaxBytes) break;
      }
      resolve({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        name: file.name || 'shop-photo.jpg',
        value: dataUrl,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Unable to read "${file.name}". Please choose another image.`));
    };
    img.src = objectUrl;
  });
}
