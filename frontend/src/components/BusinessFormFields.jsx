import { useState, useEffect, useRef, useCallback } from 'react';
import {
  SHOP_CATEGORIES as CATEGORIES,
  MAX_SHOP_IMAGES,
  reverseGeocode,
  compressShopImage,
} from '../lib/shopMedia';
import { useToast } from './Toast';
import InlineLocationMap from './InlineLocationMap';

const ADDRESS_FIELD_KEYS = new Set(['address', 'location', 'area', 'landmark', 'postal']);

export const INITIAL_BUSINESS_FORM = {
  name: '',
  ownerName: '',
  ownerPhone: '',
  category: '',
  phone: '',
  email: '',
  address: '',
  location: 'Tirur',
  area: '',
  landmark: '',
  postal: '',
  description: '',
  website: '',
  hours: '',
  open: true,
};

export function validateBusinessForm(form) {
  const e = {};
  if (!form.name.trim()) e.name = 'Business name is required.';
  if (!form.ownerPhone.trim()) e.ownerPhone = 'Owner phone number is required.';
  if (!form.category) e.category = 'Category is required.';
  if (!form.phone.trim()) e.phone = 'Phone number is required.';
  if (!form.address.trim()) e.address = 'Address is required.';
  if (!form.description.trim()) e.description = 'Service or business details are required.';
  if (!form.postal.trim()) e.postal = 'Postal code is required.';
  if (form.phone.trim() && !/^[0-9+\s-]{10,15}$/.test(form.phone.trim())) e.phone = 'Enter a valid phone number.';
  if (form.ownerPhone.trim() && !/^[0-9+\s-]{10,15}$/.test(form.ownerPhone.trim())) e.ownerPhone = 'Enter a valid owner phone number.';
  if (form.postal.trim() && !/^\d{6}$/.test(form.postal.trim())) e.postal = 'Enter a valid 6-digit PIN code.';
  return e;
}

export function buildBusinessPayload(form, coordinates, shopImages) {
  const address = [
    form.address.trim(),
    form.landmark.trim() && `Landmark: ${form.landmark.trim()}`,
    `PIN: ${form.postal.trim()}`,
  ].filter(Boolean).join(', ');
  const city = form.location.trim() || 'Tirur';
  const areaText = form.area.trim();
  const location = areaText
    ? (city.toLowerCase().includes(areaText.toLowerCase()) ? city : `${city} · ${areaText}`)
    : city;
  const mapUrl = coordinates ? `https://www.google.com/maps?q=${coordinates.lat},${coordinates.lng}` : undefined;
  const images = shopImages.map((img) => img.value || img.dataUrl);
  const { area, landmark, postal, ...business } = form;

  return {
    ...business,
    address,
    location,
    ...(coordinates ? { coordinates, mapUrl } : {}),
    images,
    ...(images[0] ? { logo: images[0] } : {}),
  };
}

function formatAccuracy(meters) {
  if (!Number.isFinite(meters) || meters <= 0) return '';
  if (meters >= 1000) return `±${(meters / 1000).toFixed(1)} km`;
  return `±${Math.round(meters)} m`;
}

export default function BusinessFormFields({
  form,
  setForm,
  errors,
  setErrors,
  coordinates,
  setCoordinates,
  shopImages,
  setShopImages,
  uploadingImages,
  setUploadingImages,
  autoDetectLocation = true,
  idPrefix = 'biz',
  onFieldChange,
}) {
  const toast = useToast();
  const [detectedPlace, setDetectedPlace] = useState('');
  const [accuracy, setAccuracy] = useState(null);
  const [pinSource, setPinSource] = useState('gps'); // 'gps' | 'map' | 'search' | 'paste'
  const [showMap, setShowMap] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [pinAddressSuggestion, setPinAddressSuggestion] = useState(null);
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef(null);
  const autoDetectAttempted = useRef(false);
  const manualAddressFields = useRef(new Set());
  const geocodeSeq = useRef(0);

  const set = (k, v) => {
    if (ADDRESS_FIELD_KEYS.has(k)) {
      manualAddressFields.current.add(k);
    }
    if (onFieldChange) onFieldChange(k, v);
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => {
      if (!e[k]) return e;
      const n = { ...e };
      delete n[k];
      return n;
    });
  };

  const applyGeoToForm = useCallback((geo, { respectManual = false, onlyEmpty = false } = {}) => {
    if (!geo) return;
    const touched = manualAddressFields.current;
    setForm((prev) => {
      const next = { ...prev };
      const canSet = (field, value) => {
        if (!value) return false;
        if (respectManual && touched.has(field)) return false;
        if (onlyEmpty) {
          if (field === 'location') return !prev.location.trim() || prev.location === 'Tirur';
          return !prev[field].trim();
        }
        return true;
      };
      if (canSet('address', geo.address)) next.address = geo.address;
      if (canSet('area', geo.area)) next.area = geo.area;
      if (canSet('landmark', geo.landmark)) next.landmark = geo.landmark;
      if (canSet('postal', geo.postal)) next.postal = geo.postal;
      if (canSet('location', geo.city)) next.location = geo.city;
      return next;
    });
    setErrors((prev) => {
      const next = { ...prev };
      if (geo.address && (!respectManual || !touched.has('address'))) delete next.address;
      if (geo.postal && (!respectManual || !touched.has('postal'))) delete next.postal;
      return next;
    });
  }, [setForm, setErrors]);

  const detectLocation = useCallback(({ silent = false } = {}) => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      if (!silent) {
        const msg = 'Automatic location detection is not supported by your browser.';
        setLocationError(msg);
        toast(msg, 'error');
      }
      return;
    }

    setLocating(true);
    if (!silent) setLocationError('');

    const geoOptions = silent
      ? { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      : { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 };

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const seq = ++geocodeSeq.current;
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        const acc = Number.isFinite(position.coords.accuracy) ? Math.round(position.coords.accuracy) : null;

        setCoordinates({ lat, lng });
        setAccuracy(acc);
        setPinSource('gps');
        setLocationError('');

        const geo = await reverseGeocode(lat, lng);
        if (seq !== geocodeSeq.current) return;
        setLocating(false);

        if (geo) {
          setDetectedPlace(geo.label || `${lat}, ${lng}`);
          const hasManualEdits = manualAddressFields.current.size > 0;
          if (silent) {
            applyGeoToForm(geo, { respectManual: true, onlyEmpty: true });
          } else if (hasManualEdits) {
            setPinAddressSuggestion(geo);
            toast('Location detected. Click "Update address from pin" if you want to replace your edited address.', 'success');
          } else {
            applyGeoToForm(geo, { respectManual: false, onlyEmpty: false });
            setPinAddressSuggestion(null);
            toast('Current location detected and filled in.', 'success');
          }
        } else {
          setDetectedPlace(`${lat}, ${lng}`);
          if (!silent) {
            toast('GPS coordinates captured. Please verify your street address below.', 'success');
          }
        }
      },
      (err) => {
        setLocating(false);
        if (silent) return;
        const msg = err?.code === 1
          ? 'Location access was denied. Allow location permission in your browser, pick on the map, or enter the address manually.'
          : 'Unable to detect your location automatically. Try picking your shop on the map or enter the address manually.';
        setLocationError(msg);
        toast(msg, 'error');
      },
      geoOptions
    );
  }, [toast, setCoordinates, applyGeoToForm]);

  useEffect(() => {
    if (!autoDetectLocation || autoDetectAttempted.current) return;
    autoDetectAttempted.current = true;

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((status) => {
          if (status.state !== 'denied') {
            detectLocation({ silent: true });
          }
        })
        .catch(() => {
          detectLocation({ silent: true });
        });
    } else {
      detectLocation({ silent: true });
    }
  }, [autoDetectLocation, detectLocation]);

  const handleMapPinSelect = useCallback(async (lat, lng, meta = {}) => {
    const seq = ++geocodeSeq.current;
    setCoordinates({ lat, lng });
    setAccuracy(null);
    setPinSource(meta.source || 'map');
    setLocationError('');
    if (meta.label) {
      setDetectedPlace(meta.label);
    }

    const geo = await reverseGeocode(lat, lng);
    if (seq !== geocodeSeq.current) return;

    if (geo) {
      setDetectedPlace(geo.label || meta.label || `${lat}, ${lng}`);
      // Never silently overwrite address inputs when dragging/clicking the pin;
      // offer a one-click prompt so the user has full control.
      setPinAddressSuggestion(geo);
    } else {
      setDetectedPlace(meta.label || `${lat}, ${lng}`);
      setPinAddressSuggestion(null);
    }
  }, [setCoordinates]);

  const handleApplyPinAddress = () => {
    if (!pinAddressSuggestion) return;
    applyGeoToForm(pinAddressSuggestion, { respectManual: false, onlyEmpty: false });
    setPinAddressSuggestion(null);
    toast('Address updated from the map pin.', 'success');
  };

  const clearDetectedLocation = () => {
    geocodeSeq.current += 1;
    setCoordinates(null);
    setAccuracy(null);
    setDetectedPlace('');
    setLocationError('');
    setPinAddressSuggestion(null);
  };

  const handleImageFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const remainingSlots = MAX_SHOP_IMAGES - shopImages.length;
    if (remainingSlots <= 0) {
      toast(`You can upload up to ${MAX_SHOP_IMAGES} shop images.`, 'error');
      return;
    }

    const toProcess = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      toast(`Only the first ${remainingSlots} image${remainingSlots === 1 ? '' : 's'} were added (maximum ${MAX_SHOP_IMAGES} photos).`, 'error');
    }

    setUploadingImages(true);
    try {
      const settled = await Promise.allSettled(toProcess.map((file) => compressShopImage(file)));
      const added = [];
      for (const item of settled) {
        if (item.status === 'fulfilled') {
          added.push(item.value);
        } else if (item.reason?.message) {
          toast(item.reason.message, 'error');
        }
      }
      if (added.length > 0) {
        setShopImages((prev) => [...prev, ...added].slice(0, MAX_SHOP_IMAGES));
      }
    } finally {
      setUploadingImages(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeShopImage = (id) => {
    setShopImages((prev) => prev.filter((img) => img.id !== id));
  };

  const makeCoverImage = (id) => {
    setShopImages((prev) => {
      const index = prev.findIndex((img) => img.id === id);
      if (index <= 0) return prev;
      const next = [...prev];
      const [chosen] = next.splice(index, 1);
      next.unshift(chosen);
      return next;
    });
  };

  const mapPreviewUrl = coordinates ? `https://www.google.com/maps?q=${coordinates.lat},${coordinates.lng}` : '';
  const isPoorAccuracy = coordinates && pinSource === 'gps' && Number.isFinite(accuracy) && accuracy > 100;
  const accuracyLabel = coordinates && pinSource === 'gps' ? formatAccuracy(accuracy) : '';

  return (
    <>
      {/* Business info */}
      <h3 style={{ fontSize: 15, color: 'var(--brand-dark)', marginBottom: 16, paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
        Business Information
      </h3>

      <div className="form-group">
        <label htmlFor={`${idPrefix}-name`}>Business Name <span style={{ color: 'var(--danger)' }}>*</span></label>
        <input id={`${idPrefix}-name`} className="form-control" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Kerala Bakery" required aria-required="true" />
        {errors.name && <span className="form-error" role="alert">{errors.name}</span>}
      </div>

      <div className="form-group">
        <label htmlFor={`${idPrefix}-owner`}>Owner Name</label>
        <input id={`${idPrefix}-owner`} className="form-control" value={form.ownerName} onChange={(e) => set('ownerName', e.target.value)} placeholder="Your name" />
      </div>

      <div className="form-group">
        <label htmlFor={`${idPrefix}-owner-phone`}>Owner Phone Number <span style={{ color: 'var(--danger)' }}>*</span></label>
        <input id={`${idPrefix}-owner-phone`} className="form-control" type="tel" inputMode="tel" value={form.ownerPhone} onChange={(e) => set('ownerPhone', e.target.value)} placeholder="Enter owner phone number" required aria-required="true" />
        {errors.ownerPhone && <span className="form-error" role="alert">{errors.ownerPhone}</span>}
      </div>

      <div className="form-group">
        <label htmlFor={`${idPrefix}-cat`}>Category <span style={{ color: 'var(--danger)' }}>*</span></label>
        <select id={`${idPrefix}-cat`} className="form-control" value={form.category} onChange={(e) => set('category', e.target.value)} required aria-required="true">
          <option value="">Select a category…</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        {errors.category && <span className="form-error" role="alert">{errors.category}</span>}
      </div>

      <div className="biz-form-two-col">
        <div className="form-group">
          <label htmlFor={`${idPrefix}-phone`}>Phone <span style={{ color: 'var(--danger)' }}>*</span></label>
          <input id={`${idPrefix}-phone`} className="form-control" type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="e.g. 9400000000" required />
          {errors.phone && <span className="form-error" role="alert">{errors.phone}</span>}
        </div>
        <div className="form-group">
          <label htmlFor={`${idPrefix}-email`}>Email</label>
          <input id={`${idPrefix}-email`} className="form-control" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="business@email.com" />
        </div>
      </div>

      <div className="form-group">
        <label htmlFor={`${idPrefix}-details`}>Service / business details <span style={{ color: 'var(--danger)' }}>*</span></label>
        <textarea id={`${idPrefix}-details`} className="form-control" rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Describe your shop or service" required />
        {errors.description && <span className="form-error" role="alert">{errors.description}</span>}
      </div>

      {/* Shop Images (Multiple Upload) */}
      <h3 style={{ fontSize: 15, color: 'var(--brand-dark)', margin: '22px 0 12px', paddingBottom: 8, borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span>Shop Images</span>
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-soft)' }}>
          {shopImages.length} / {MAX_SHOP_IMAGES} photos
        </span>
      </h3>

      <div className="form-group">
        <input
          ref={fileInputRef}
          id={`${idPrefix}-shop-images`}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(e) => handleImageFiles(e.target.files)}
          style={{ display: 'none' }}
        />

        {shopImages.length < MAX_SHOP_IMAGES && (
          <div
            className={`shop-upload-dropzone${dragActive ? ' is-dragging' : ''}`}
            role="button"
            tabIndex={0}
            aria-label="Upload multiple shop images"
            onClick={() => !uploadingImages && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !uploadingImages) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (!uploadingImages) handleImageFiles(e.dataTransfer.files);
            }}
          >
            <div className="shop-upload-icon" aria-hidden="true">📷</div>
            <div className="shop-upload-title">
              {uploadingImages ? 'Processing shop photos…' : 'Click or drag & drop to upload shop photos'}
            </div>
            <div className="shop-upload-subtitle">
              Select multiple images at once (up to {MAX_SHOP_IMAGES} JPG, PNG, or WebP photos). First photo is used as your cover image.
            </div>
          </div>
        )}

        {shopImages.length > 0 && (
          <div className="shop-images-grid" role="list" aria-label="Selected shop photos">
            {shopImages.map((img, index) => (
              <div key={img.id} className={`shop-image-tile${index === 0 ? ' is-cover' : ''}`} role="listitem">
                <img src={img.value || img.dataUrl} alt={img.name || `Shop photo ${index + 1}`} />
                {index === 0 ? (
                  <span className="shop-image-badge">Cover</span>
                ) : (
                  <button
                    type="button"
                    className="shop-image-cover-btn"
                    onClick={() => makeCoverImage(img.id)}
                    title="Set as cover image"
                  >
                    Set Cover
                  </button>
                )}
                <button
                  type="button"
                  className="shop-image-remove-btn"
                  onClick={() => removeShopImage(img.id)}
                  aria-label={`Remove photo ${index + 1}`}
                  title="Remove photo"
                >
                  ✕
                </button>
              </div>
            ))}
            {shopImages.length < MAX_SHOP_IMAGES && (
              <button
                type="button"
                className="shop-image-add-tile"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingImages}
              >
                <span style={{ fontSize: 22, lineHeight: 1 }}>＋</span>
                <span>Add More</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Location & Address (with Automatic Location Detection + Inline Map) */}
      <h3 style={{ fontSize: 15, color: 'var(--brand-dark)', margin: '22px 0 12px', paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
        Shop Location &amp; Address
      </h3>

      <div className={`biz-location-bar${coordinates ? ' is-detected' : ''}`} aria-live="polite">
        <div className="biz-location-info">
          <span className="biz-location-pin" aria-hidden="true">{coordinates ? '✅' : '📍'}</span>
          <div>
            <strong className="biz-location-title">
              {locating
                ? 'Detecting your location automatically…'
                : coordinates
                  ? (pinSource === 'gps' ? 'Location detected' : 'Pin set on map')
                  : 'Automatic Location Detection'}
              {accuracyLabel && !locating && (
                <span className={`biz-location-accuracy${isPoorAccuracy ? ' is-approx' : ''}`}>
                  {accuracyLabel}
                </span>
              )}
            </strong>
            <span className="biz-location-sub">
              {locating
                ? 'Fetching GPS coordinates and nearby street address…'
                : coordinates
                  ? `${detectedPlace ? `${detectedPlace} · ` : ''}${coordinates.lat}, ${coordinates.lng}`
                  : 'Use GPS detection or pick your exact shop spot on the map.'}
            </span>
            {isPoorAccuracy && !locating && (
              <span className="biz-location-hint">
                Approximate location detected. Drag the pin on the map for your exact shop.
              </span>
            )}
            {coordinates && mapPreviewUrl && (
              <a
                href={mapPreviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="biz-location-map-link"
              >
                View detected pin on Google Maps ↗
              </a>
            )}
            {locationError && (
              <span className="form-error" role="alert" style={{ marginTop: 4 }}>{locationError}</span>
            )}
          </div>
        </div>
        <div className="biz-location-actions">
          <button
            type="button"
            className={`btn btn-sm ${showMap ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setShowMap((open) => !open)}
            aria-expanded={showMap}
          >
            {showMap ? 'Hide map' : '🗺️ Pick on map'}
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => detectLocation({ silent: false })}
            disabled={locating}
          >
            {locating ? 'Detecting…' : coordinates ? '↻ Re-detect' : '📍 Detect'}
          </button>
          {coordinates && !locating && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={clearDetectedLocation}
              title="Clear GPS pin"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {showMap && (
        <InlineLocationMap
          coordinates={coordinates}
          accuracy={pinSource === 'gps' ? accuracy : null}
          onSelectLocation={handleMapPinSelect}
        />
      )}

      {pinAddressSuggestion && (
        <div className="biz-address-sync-bar" role="status">
          <div className="biz-address-sync-copy">
            <strong>Pin moved to a new address</strong>
            <span>
              {pinAddressSuggestion.address || pinAddressSuggestion.label || `${coordinates?.lat}, ${coordinates?.lng}`}
              {pinAddressSuggestion.postal ? ` · PIN ${pinAddressSuggestion.postal}` : ''}
            </span>
          </div>
          <div className="biz-address-sync-actions">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleApplyPinAddress}
            >
              Update address from pin
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setPinAddressSuggestion(null)}
              aria-label="Keep current address"
            >
              Keep mine
            </button>
          </div>
        </div>
      )}

      <div className="form-group">
        <label htmlFor={`${idPrefix}-address`}>Address <span style={{ color: 'var(--danger)' }}>*</span></label>
        <input id={`${idPrefix}-address`} className="form-control" value={form.address} onChange={(e) => set('address', e.target.value)} placeholder="Full shop address" required />
        {errors.address && <span className="form-error" role="alert">{errors.address}</span>}
      </div>

      <div className="biz-form-two-col">
        <div className="form-group">
          <label htmlFor={`${idPrefix}-location`}>City / Town</label>
          <input id={`${idPrefix}-location`} className="form-control" value={form.location} onChange={(e) => set('location', e.target.value)} placeholder="Tirur" />
        </div>
        <div className="form-group">
          <label htmlFor={`${idPrefix}-area`}>Area / Locality</label>
          <input id={`${idPrefix}-area`} className="form-control" value={form.area} onChange={(e) => set('area', e.target.value)} placeholder="e.g. Main Road" />
        </div>
      </div>

      <div className="form-group">
        <label htmlFor={`${idPrefix}-landmark`}>Landmark</label>
        <input id={`${idPrefix}-landmark`} className="form-control" value={form.landmark} onChange={(e) => set('landmark', e.target.value)} placeholder="Nearby landmark" />
      </div>

      <div className="biz-form-two-col">
        <div className="form-group">
          <label htmlFor={`${idPrefix}-postal`}>Postal code <span style={{ color: 'var(--danger)' }}>*</span></label>
          <input id={`${idPrefix}-postal`} className="form-control" inputMode="numeric" maxLength={6} value={form.postal} onChange={(e) => set('postal', e.target.value)} placeholder="676101" required />
          {errors.postal && <span className="form-error" role="alert">{errors.postal}</span>}
        </div>
        <div className="form-group">
          <label htmlFor={`${idPrefix}-hours`}>Working hours</label>
          <input id={`${idPrefix}-hours`} className="form-control" value={form.hours} onChange={(e) => set('hours', e.target.value)} placeholder="e.g. 9 AM – 8 PM" />
        </div>
      </div>

      <div className="form-group">
        <label htmlFor={`${idPrefix}-web`}>Website (optional)</label>
        <input id={`${idPrefix}-web`} className="form-control" type="url" value={form.website} onChange={(e) => set('website', e.target.value)} placeholder="https://yourbusiness.com" />
      </div>

      <div className="form-group">
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input type="checkbox" checked={form.open} onChange={(e) => set('open', e.target.checked)} style={{ width: 16, height: 16 }} />
          <span style={{ fontSize: 13.5, fontWeight: 600 }}>Business is currently open</span>
        </label>
      </div>
    </>
  );
}
