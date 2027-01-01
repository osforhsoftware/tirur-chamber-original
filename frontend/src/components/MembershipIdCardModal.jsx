import { createPortal } from 'react-dom';
import tirurLogo from '../img/images (10).jpg';

export default function MembershipIdCardModal({ membership, qr, onClose }) {
  if (!membership || !qr) return null;
  const validUntil = membership.membershipExpiryDate
    ? new Date(membership.membershipExpiryDate).toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : '—';

  return createPortal(
    <div
      className="id-card-modal"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="id-card-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Chamber membership ID card"
      >
        <div className="id-card-modal-head">
          <span className="id-card-modal-title">Membership ID Card</span>
          <button
            className="id-card-close"
            type="button"
            onClick={onClose}
            aria-label="Close ID card"
          >
            ×
          </button>
        </div>

        <article className="membership-id-card">
          <header>
            <span className="membership-id-logo">
              <img src={tirurLogo} alt="Tirur Chamber of Commerce logo" />
            </span>
            <div className="membership-id-brand">
              <small>TIRUR CHAMBER OF COMMERCE</small>
              <h2>MEMBER ID CARD</h2>
            </div>
            <em>ACTIVE</em>
          </header>
          <main>
            <div className="membership-id-details">
              <h3>{membership.businessName}</h3>
              <p>{membership.ownerName || 'Chamber Member'}</p>
              <strong>{membership.membershipNumber || qr.membershipNumber}</strong>
              <small>
                {membership.plan || 'Chamber membership'} · Valid until {validUntil}
              </small>
            </div>
            <div className="membership-id-qr">
              <img src={qr.imageDataUrl} alt="QR code to verify this membership" />
            </div>
          </main>
        </article>

        <div className="id-card-actions">
          <button
            className="btn btn-outline btn-sm"
            type="button"
            onClick={() => window.print()}
          >
            Print
          </button>
          <button
            className="btn btn-primary btn-sm"
            type="button"
            onClick={onClose}
          >
            Done
          </button>
        </div>
      </section>
    </div>,
    document.body
  );
}
