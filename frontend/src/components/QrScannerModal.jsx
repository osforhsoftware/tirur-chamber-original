import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { publicApi } from '../lib/api';

function extractVerificationCode(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    const paramCode = parsed.searchParams.get('publicId')
      || parsed.searchParams.get('code')
      || parsed.searchParams.get('id');
    if (paramCode) return paramCode.trim();

    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length > 0) {
      return decodeURIComponent(parts[parts.length - 1]).trim();
    }
  } catch {
    // Raw verification code (not a URL)
  }

  return trimmed;
}

const formatDate = (value) => (
  value ? new Date(value).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' }) : '—'
);

export default function QrScannerModal({ open, onClose }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const scanningRef = useRef(false);
  const fileInputRef = useRef(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [scannedRaw, setScannedRaw] = useState('');
  const [verifiedMember, setVerifiedMember] = useState(null);

  const stopCamera = useCallback(() => {
    scanningRef.current = false;
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const verifyCode = useCallback(async (rawInput) => {
    const code = extractVerificationCode(rawInput);
    if (!code) {
      setLookupError('Please scan a valid Chamber QR code or enter a verification code.');
      return;
    }

    setScannedRaw(code);
    setLookupError('');
    setVerifiedMember(null);
    setLookingUp(true);
    try {
      let result;
      try {
        result = await publicApi.memberPublic(encodeURIComponent(code));
      } catch {
        result = await publicApi.memberByCode(encodeURIComponent(code));
      }
      if (result?.member) {
        setVerifiedMember(result.member);
      } else {
        setLookupError('No Chamber member found for this QR code.');
      }
    } catch (error) {
      setLookupError(error.message || 'Unable to verify this QR code.');
    } finally {
      setLookingUp(false);
    }
  }, []);

  const scanFrame = useCallback(() => {
    if (!scanningRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
        if (decoded?.data) {
          stopCamera();
          verifyCode(decoded.data);
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  }, [stopCamera, verifyCode]);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError('');
    setLookupError('');
    setVerifiedMember(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not supported in this browser. Use "Scan from image" or enter the code manually.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      scanningRef.current = true;
      rafRef.current = requestAnimationFrame(scanFrame);
    } catch (error) {
      stopCamera();
      setCameraError(
        error?.name === 'NotAllowedError'
          ? 'Camera permission denied. Allow camera access or use "Scan from image" / manual code.'
          : 'Unable to start camera. Use "Scan from image" or enter the code manually.'
      );
    }
  }, [scanFrame, stopCamera]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return undefined;
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    startCamera();

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        stopCamera();
        onClose?.();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
      stopCamera();
    };
  }, [open, onClose, startCamera, stopCamera]);

  const handleImageFileScan = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    stopCamera();
    setCameraError('');
    setLookupError('');
    setVerifiedMember(null);

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const canvas = canvasRef.current || document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        setLookupError('Unable to read QR image in this browser.');
        return;
      }
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);
      if (!decoded?.data) {
        setLookupError('No QR code was detected in that image. Please try a clearer image.');
        return;
      }
      verifyCode(decoded.data);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setLookupError('Unable to open that image file.');
    };
    img.src = objectUrl;
  };

  if (!open) return null;

  const isMemberActive = verifiedMember?.status === 'active';

  return (
    <div
      className="modal-bg open"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          stopCamera();
          onClose?.();
        }
      }}
    >
      <div className="modal-box qr-scanner-modal">
        <div className="modal-box-head">
          <div>
            <h2 id="qr-scanner-modal-title">Scan Member QR Code</h2>
            <p className="text-soft">Point the camera at a Tirur Chamber Member QR code to verify status instantly.</p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            aria-label="Close QR scanner"
            onClick={() => {
              stopCamera();
              onClose?.();
            }}
          >
            ✕
          </button>
        </div>

        <canvas ref={canvasRef} style={{ display: 'none' }} />

        {!verifiedMember && (
          <div className="qr-scanner-viewport">
            <video ref={videoRef} playsInline muted className={cameraActive ? 'is-live' : ''} />
            {cameraActive && <div className="qr-scanner-frame" aria-hidden="true" />}
            {!cameraActive && (
              <div className="qr-scanner-placeholder">
                <span>📷</span>
                <p>{cameraError || 'Camera is paused.'}</p>
              </div>
            )}
          </div>
        )}

        <div className="qr-scanner-controls">
          {!cameraActive ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={startCamera}>
              📷 {verifiedMember ? 'Scan Another QR' : 'Start Camera'}
            </button>
          ) : (
            <button type="button" className="btn btn-outline btn-sm" onClick={stopCamera}>
              ⏹ Stop Camera
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="sr-only-input"
            onChange={handleImageFileScan}
          />
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            🖼️ Scan from Image
          </button>
        </div>

        <form
          className="qr-scanner-manual"
          onSubmit={(event) => {
            event.preventDefault();
            stopCamera();
            verifyCode(manualCode);
          }}
        >
          <input
            value={manualCode}
            onChange={(event) => setManualCode(event.target.value)}
            placeholder="Or enter/paste QR code or verification URL..."
            aria-label="QR verification code or URL"
          />
          <button type="submit" className="btn btn-outline btn-sm" disabled={lookingUp || !manualCode.trim()}>
            {lookingUp ? 'Checking...' : 'Verify'}
          </button>
        </form>

        {lookingUp && <div className="alert alert-info">Verifying member QR ({scannedRaw})…</div>}
        {lookupError && <div className="alert alert-danger" role="alert">{lookupError}</div>}

        {verifiedMember && (
          <div className={`qr-verified-card${isMemberActive ? ' is-valid' : ' is-invalid'}`}>
            <div className="qr-verified-head">
              <div>
                <h3>{verifiedMember.businessName || 'Chamber Member'}</h3>
                <p className="text-soft">{verifiedMember.ownerName || '—'} · {verifiedMember.category || 'Business'}</p>
              </div>
              <span className={`status ${isMemberActive ? 'active' : 'declined'}`}>
                {isMemberActive ? '✓ Active Member' : (verifiedMember.status || 'Inactive')}
              </span>
            </div>
            <dl className="qr-verified-grid">
              <div><dt>Membership #</dt><dd>{verifiedMember.membershipNumber || verifiedMember.verificationId || '—'}</dd></div>
              <div><dt>Valid Until</dt><dd>{formatDate(verifiedMember.membershipExpiryDate)}</dd></div>
              <div><dt>Phone</dt><dd>{verifiedMember.phone || '—'}</dd></div>
              <div><dt>Email</dt><dd>{verifiedMember.email || '—'}</dd></div>
            </dl>
            <div className="qr-verified-actions">
              <a
                href={`/chamber-member-profile?publicId=${encodeURIComponent(verifiedMember.verificationId || scannedRaw)}`}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline btn-sm"
              >
                Open Public Verification ↗
              </a>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setManualCode('');
                  startCamera();
                }}
              >
                Scan Next QR
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
