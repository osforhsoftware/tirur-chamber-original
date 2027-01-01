import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../lib/api';
import { MAX_SHOPS_PER_OWNER } from '../lib/shopMedia';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import BusinessFormFields, {
  INITIAL_BUSINESS_FORM,
  validateBusinessForm,
  buildBusinessPayload,
} from '../components/BusinessFormFields';

export default function ListBusiness() {
  const toast = useToast();
  const { isLoggedIn, user, isShopOwner } = useAuth();
  const [form, setForm] = useState({
    ...INITIAL_BUSINESS_FORM,
    ownerName: user?.name || '',
    ownerPhone: user?.phone || '',
  });
  const [shopQuota, setShopQuota] = useState({ count: 0, limit: MAX_SHOPS_PER_OWNER, loaded: false });
  const [coordinates, setCoordinates] = useState(null);
  const [shopImages, setShopImages] = useState([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!isLoggedIn || !isShopOwner) return undefined;
    let active = true;
    apiRequest('/shop-owner/businesses')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res.businesses) ? res.businesses : (res.business ? [res.business] : []);
        setShopQuota({
          count: Number(res.count ?? list.length) || 0,
          limit: Number(res.limit) || MAX_SHOPS_PER_OWNER,
          loaded: true,
        });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isLoggedIn, isShopOwner]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const validationErrors = validateBusinessForm(form);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setLoading(true);
    try {
      const payload = buildBusinessPayload(form, coordinates, shopImages);
      await apiRequest('/businesses', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSuccess(true);
      toast('Business listing submitted for admin approval.', 'success');
    } catch (err) {
      toast(err.message || 'Submission failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  if (success) return (
    <div className="container" style={{ padding: '48px 16px', maxWidth: 560, textAlign: 'center' }}>
      <div style={{ fontSize: 52, marginBottom: 16 }}>🎉</div>
      <h2 style={{ fontSize: 22, fontWeight: 800, color: 'var(--brand-dark)', marginBottom: 10 }}>Your listing is submitted for review</h2>
      <p style={{ color: 'var(--ink-soft)', fontSize: 14.5, marginBottom: 20 }}>
        The admin team will review your business details before it appears in the directory.
        You can manage your profile from the Shop Owner dashboard.
      </p>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
        <Link to="/directory" className="btn btn-primary">View Directory</Link>
        <Link to="/shop-owner" className="btn btn-outline">My Dashboard</Link>
      </div>
    </div>
  );

  if (!isLoggedIn) return (
    <div className="container" style={{ padding: '48px 16px', maxWidth: 480, textAlign: 'center' }}>
      <div style={{ fontSize: 44, marginBottom: 14 }}>🏪</div>
      <h2 style={{ fontSize: 20, fontWeight: 800, color: 'var(--brand-dark)', marginBottom: 10 }}>List Your Business for Free</h2>
      <p style={{ color: 'var(--ink-soft)', fontSize: 14, marginBottom: 20 }}>
        Create a free account to add your business to the Tirur Chamber of Commerce directory and reach local customers.
      </p>
      <Link to="/login?role=shop_owner" className="btn btn-primary btn-lg">Create Free Account</Link>
    </div>
  );

  if (isShopOwner && shopQuota.loaded && shopQuota.count >= shopQuota.limit) return (
    <div className="container" style={{ padding: '48px 16px', maxWidth: 540, textAlign: 'center' }}>
      <div style={{ fontSize: 44, marginBottom: 14 }}>🏪</div>
      <h2 style={{ fontSize: 21, fontWeight: 800, color: 'var(--brand-dark)', marginBottom: 10 }}>
        Shop Limit Reached ({shopQuota.count} / {shopQuota.limit})
      </h2>
      <p style={{ color: 'var(--ink-soft)', fontSize: 14.5, marginBottom: 22 }}>
        Each Shop Owner account can register up to {shopQuota.limit} shops. Edit or remove an existing shop from your dashboard to add another one.
      </p>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
        <Link to="/shop-owner" className="btn btn-primary">Manage My Shops</Link>
        <Link to="/directory" className="btn btn-outline">View Directory</Link>
      </div>
    </div>
  );

  return (
    <div className="container" style={{ padding: '24px 16px', maxWidth: 640 }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 24, fontWeight: 800, color: 'var(--brand-dark)', marginBottom: 6 }}>
          List Your Business <span className="nav-badge" style={{ fontSize: 12, verticalAlign: 'middle' }}>FREE</span>
        </h1>
        <p style={{ color: 'var(--ink-soft)', fontSize: 14, margin: 0 }}>
          Get discovered by thousands of people in Tirur. Free to list, no hidden charges.
        </p>
      </div>

      <div className="form-card">
        <form onSubmit={handleSubmit} noValidate>
          <BusinessFormFields
            form={form}
            setForm={setForm}
            errors={errors}
            setErrors={setErrors}
            coordinates={coordinates}
            setCoordinates={setCoordinates}
            shopImages={shopImages}
            setShopImages={setShopImages}
            uploadingImages={uploadingImages}
            setUploadingImages={setUploadingImages}
            autoDetectLocation={isLoggedIn}
            idPrefix="biz"
          />

          <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={loading || uploadingImages}>
            {loading ? 'Submitting…' : 'Submit Business Listing'}
          </button>
        </form>
      </div>

      <p style={{ fontSize: 12, color: 'var(--ink-soft)', textAlign: 'center', marginTop: 14 }}>
        Your free listing will appear in the directory after admin approval.
      </p>
    </div>
  );
}
