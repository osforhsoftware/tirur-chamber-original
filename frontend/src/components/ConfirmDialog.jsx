import { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';

const ConfirmContext = createContext(null);

const TONE_STYLES = {
  danger: {
    badgeBg: '#fdecec',
    badgeColor: '#c93434',
    buttonBg: '#d64545',
    buttonHover: '#b93434',
    symbol: '!',
  },
  success: {
    badgeBg: '#e8f6f0',
    badgeColor: '#0f6e51',
    buttonBg: '#0f6e51',
    buttonHover: '#0b563f',
    symbol: '✓',
  },
  warning: {
    badgeBg: '#fff6e5',
    badgeColor: '#b76e00',
    buttonBg: '#d98200',
    buttonHover: '#b76e00',
    symbol: '!',
  },
  primary: {
    badgeBg: '#eaf1fb',
    badgeColor: '#1d4ed8',
    buttonBg: '#1d4ed8',
    buttonHover: '#1e40af',
    symbol: '?',
  },
};

export function ConfirmProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const resolverRef = useRef(null);

  const confirm = useCallback((options = {}) => {
    const normalized = typeof options === 'string' ? { message: options } : options;
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setDialog({
        title: normalized.title || 'Please Confirm',
        message: normalized.message || 'Are you sure you want to continue?',
        confirmText: normalized.confirmText || 'Confirm',
        cancelText: normalized.cancelText || 'Cancel',
        tone: normalized.tone || 'primary',
      });
    });
  }, []);

  const handleClose = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    if (resolve) resolve(result);
  }, []);

  useEffect(() => {
    if (!dialog) return;
    function onKeyDown(e) {
      if (e.key === 'Escape') handleClose(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog, handleClose]);

  const tone = TONE_STYLES[dialog?.tone] || TONE_STYLES.primary;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
          aria-describedby="confirm-dialog-message"
          onClick={() => handleClose(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: 'rgba(15, 23, 42, 0.48)',
            backdropFilter: 'blur(2px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            animation: 'confirmFadeIn 0.16s ease',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 420,
              background: '#ffffff',
              borderRadius: 16,
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.24)',
              padding: '24px 24px 20px',
              animation: 'confirmPopIn 0.18s ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
              <div
                aria-hidden="true"
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  background: tone.badgeBg,
                  color: tone.badgeColor,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 20,
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                {tone.symbol}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3
                  id="confirm-dialog-title"
                  style={{
                    margin: 0,
                    fontSize: 17,
                    fontWeight: 700,
                    color: '#1a2420',
                    lineHeight: 1.3,
                  }}
                >
                  {dialog.title}
                </h3>
                <p
                  id="confirm-dialog-message"
                  style={{
                    margin: '8px 0 0',
                    fontSize: 14,
                    color: '#4b5563',
                    lineHeight: 1.5,
                    wordBreak: 'break-word',
                  }}
                >
                  {dialog.message}
                </p>
              </div>
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 10,
                marginTop: 22,
              }}
            >
              <button
                type="button"
                onClick={() => handleClose(false)}
                style={{
                  padding: '9px 18px',
                  borderRadius: 10,
                  border: '1px solid #d1d5db',
                  background: '#ffffff',
                  color: '#374151',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {dialog.cancelText}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => handleClose(true)}
                style={{
                  padding: '9px 18px',
                  borderRadius: 10,
                  border: 'none',
                  background: tone.buttonBg,
                  color: '#ffffff',
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {dialog.confirmText}
              </button>
            </div>
          </div>
          <style>{`
            @keyframes confirmFadeIn { from { opacity: 0; } to { opacity: 1; } }
            @keyframes confirmPopIn { from { opacity: 0; transform: scale(0.94) translateY(8px); } to { opacity: 1; transform: scale(1) translateY(0); } }
          `}</style>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be inside ConfirmProvider');
  return ctx;
}
