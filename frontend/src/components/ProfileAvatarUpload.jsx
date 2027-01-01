import { useEffect, useId, useRef, useState } from 'react';
import { mediaUrl } from '../lib/api';

export const MAX_PROFILE_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export default function ProfileAvatarUpload({
  value = '',
  name = '',
  onChange,
  disabled = false,
  label = 'Profile Photo',
  helperText = 'Optional · JPG, PNG, or WebP up to 2 MB',
}) {
  const inputId = useId();
  const inputRef = useRef(null);
  const [error, setError] = useState('');
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [value]);

  const initial = (String(name || '').trim().charAt(0) || 'U').toUpperCase();
  const previewSrc = value ? mediaUrl(value) : '';
  const showPreview = Boolean(previewSrc && !imgBroken);

  const handleFileChange = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError('');
    const validType = ALLOWED_MIME_TYPES.has(file.type)
      || /\.(jpe?g|png|webp)$/i.test(file.name || '');
    if (!validType) {
      setError('Please select a JPG, PNG, or WebP image.');
      return;
    }

    if (file.size > MAX_PROFILE_IMAGE_BYTES) {
      setError('Profile image must be 2 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result.startsWith('data:image/')) {
        setError('Unable to read the selected image.');
        return;
      }
      onChange?.(result);
    };
    reader.onerror = () => {
      setError('Unable to read the selected image. Please try another file.');
    };
    reader.readAsDataURL(file);
  };

  const handleRemove = () => {
    setError('');
    onChange?.('');
  };

  return (
    <div className="profile-avatar-upload">
      <div className="profile-avatar-upload-preview" aria-hidden="true">
        {showPreview ? (
          <img
            src={previewSrc}
            alt=""
            onError={() => setImgBroken(true)}
          />
        ) : (
          <span>{initial}</span>
        )}
      </div>

      <div className="profile-avatar-upload-body">
        <div className="profile-avatar-upload-label">{label}</div>
        <p className="profile-avatar-upload-hint">{helperText}</p>
        <div className="profile-avatar-upload-actions">
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            onChange={handleFileChange}
            disabled={disabled}
            className="sr-only-input"
          />
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => inputRef.current?.click()}
            disabled={disabled}
          >
            {value ? 'Change photo' : 'Upload photo'}
          </button>
          {value && (
            <button
              type="button"
              className="btn btn-outline btn-sm profile-avatar-remove"
              onClick={handleRemove}
              disabled={disabled}
            >
              Remove
            </button>
          )}
        </div>
        {error && (
          <p className="profile-avatar-upload-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
