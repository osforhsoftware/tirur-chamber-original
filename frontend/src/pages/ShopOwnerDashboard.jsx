import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiRequest, mediaUrl } from '../lib/api';
import {
  SHOP_CATEGORIES,
  MAX_SHOPS_PER_OWNER,
  MAX_SHOP_IMAGES,
  reverseGeocode,
  compressShopImage,
} from '../lib/shopMedia';
import { useToast } from '../components/Toast.jsx';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import MembershipIdCardModal from '../components/MembershipIdCardModal.jsx';
import ProfileAvatarUpload from '../components/ProfileAvatarUpload.jsx';

const emptyJob = {
  businessId: '',
  title: '',
  description: '',
  location: '',
  employmentType: 'Full-time',
  category: '',
  requirements: '',
  skills: '',
  salary: '',
  quantity: 1,
  experience: '',
  education: '',
  applicationMethod: 'tirur_connect',
  applicationLink: '',
  closingDate: '',
};

const createEmptyShopDraft = (profile) => ({
  name: '',
  ownerName: profile?.name || '',
  ownerPhone: profile?.phone || '',
  category: '',
  phone: profile?.phone || '',
  email: profile?.email || '',
  description: '',
  address: '',
  location: 'Tirur',
  website: '',
  hours: '',
  open: true,
});

function Table({ headings, children }) {
  return (
    <div className="table-wrap admin-table-wrap">
      <table className="data-table">
        <thead>
          <tr>{headings.map((heading) => <th key={heading}>{heading}</th>)}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function EmptyRow({ columns, children }) {
  return <tr><td colSpan={columns} className="text-soft">{children}</td></tr>;
}

function dateLabel(value) {
  return value ? new Date(value).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
}

function statusBadgeClass(status) {
  if (status === 'approved' || status === 'active' || status === 'published') return 'tag tag-approved';
  if (status === 'rejected' || status === 'suspended') return 'tag tag-rejected';
  return 'tag tag-pending';
}

function buildInitialShopImages(shop) {
  const urls = Array.isArray(shop?.images) && shop.images.length > 0
    ? [...shop.images]
    : (shop?.logo ? [shop.logo] : []);
  if (shop?.logo && urls.includes(shop.logo) && urls[0] !== shop.logo) {
    const rest = urls.filter((item) => item !== shop.logo);
    urls.splice(0, urls.length, shop.logo, ...rest);
  }
  return urls.filter(Boolean).slice(0, MAX_SHOP_IMAGES).map((value, idx) => ({
    id: `existing-${shop?._id || 'shop'}-${idx}`,
    name: `Shop photo ${idx + 1}`,
    value,
  }));
}

async function loadRazorpay() {
  if (window.Razorpay) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Payment checkout is unavailable.'));
    document.head.appendChild(script);
  });
}

export default function ShopOwnerDashboard() {
  const { isChamberMember, updateUser } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState(null);
  const [profileImage, setProfileImage] = useState('');
  const [businesses, setBusinesses] = useState([]);
  const [shopLimit, setShopLimit] = useState(MAX_SHOPS_PER_OWNER);
  const [summary, setSummary] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [applications, setApplications] = useState([]);
  const [membership, setMembership] = useState(null);
  const [qr, setQr] = useState(null);
  const [members, setMembers] = useState([]);
  const [idCardOpen, setIdCardOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [resumeError, setResumeError] = useState('');
  const [resumeLoading, setResumeLoading] = useState(false);

  // Multi-shop editor state
  const [shopEditorOpen, setShopEditorOpen] = useState(false);
  const [editingShopId, setEditingShopId] = useState('');
  const [shopDraft, setShopDraft] = useState(() => createEmptyShopDraft(null));
  const [shopImages, setShopImages] = useState([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [coordinates, setCoordinates] = useState(null);
  const [detectedPlace, setDetectedPlace] = useState('');
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const fileInputRef = useRef(null);
  const shopFormRef = useRef(null);

  // Jobs & membership state
  const [jobDraft, setJobDraft] = useState(emptyJob);
  const [editingJob, setEditingJob] = useState('');
  const [membershipPlan, setMembershipPlan] = useState('Silver - ₹2,500/yr');
  const [membershipShopId, setMembershipShopId] = useState('');

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const requests = [
        apiRequest('/shop-owner/profile'),
        apiRequest('/shop-owner/businesses'),
        apiRequest('/shop-owner/dashboard'),
        apiRequest('/shop-owner/jobs'),
        apiRequest('/shop-owner/applications'),
        apiRequest(isChamberMember ? '/chamber-member/membership' : '/shop-owner/membership'),
        apiRequest('/shop-owner/notifications'),
      ];
      if (isChamberMember) {
        requests.push(
          apiRequest('/chamber-member/qr').catch(() => ({ qr: null })),
          apiRequest('/chamber-member/all-active-members').catch(() => ({ members: [] })),
        );
      }

      const [
        profileResult,
        businessResult,
        dashboardResult,
        jobsResult,
        applicationsResult,
        membershipResult,
        notificationsResult,
        qrResult,
        membersResult,
      ] = await Promise.all(requests);

      const loadedProfile = profileResult.user;
      const loadedShops = Array.isArray(businessResult.businesses)
        ? businessResult.businesses
        : (businessResult.business ? [businessResult.business] : []);
      const resolvedLimit = Number(businessResult.limit || dashboardResult.shopLimit) || MAX_SHOPS_PER_OWNER;

      setProfile(loadedProfile);
      setProfileImage(loadedProfile?.profileImage || '');
      setBusinesses(loadedShops);
      setShopLimit(resolvedLimit);
      setSummary(dashboardResult);
      setJobs(jobsResult.data || []);
      setApplications(applicationsResult.data || []);
      setMembership(membershipResult.membership || null);
      setNotifications(notificationsResult.data || []);
      if (isChamberMember) {
        setQr(qrResult?.qr || null);
        setMembers(membersResult?.members || []);
      }

      if (loadedShops.length > 0) {
        setMembershipShopId((prev) => (prev && loadedShops.some((s) => s._id === prev) ? prev : loadedShops[0]._id));
        setJobDraft((prev) => ({
          ...prev,
          businessId: prev.businessId && loadedShops.some((s) => s._id === prev.businessId) ? prev.businessId : loadedShops[0]._id,
        }));
      }
    } catch (requestError) {
      setError(requestError.message || 'Unable to load the Shop Owner dashboard.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadData().catch(() => {}); }, []);

  useEffect(() => {
    if (tab !== 'resumes') return undefined;
    let active = true;
    setResumeLoading(true);
    setResumeError('');
    apiRequest('/resumes')
      .then((result) => { if (active) setResumes(result.data || []); })
      .catch((requestError) => { if (active) setResumeError(requestError.message || 'Candidate CV access is unavailable.'); })
      .finally(() => { if (active) setResumeLoading(false); });
    return () => { active = false; };
  }, [tab]);

  const limitReached = businesses.length >= shopLimit;
  const remainingSlots = Math.max(0, shopLimit - businesses.length);

  function openCreateShopForm() {
    if (limitReached) {
      toast(`Maximum limit of ${shopLimit} shops reached.`, 'error');
      return;
    }
    setEditingShopId('');
    setShopDraft(createEmptyShopDraft(profile));
    setShopImages([]);
    setCoordinates(null);
    setDetectedPlace('');
    setLocationError('');
    setShopEditorOpen(true);
    setTab('business');
    setTimeout(() => shopFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }

  function openEditShopForm(shop) {
    setEditingShopId(shop._id);
    setShopDraft({
      name: shop.name || shop.businessName || '',
      ownerName: shop.ownerName || profile?.name || '',
      ownerPhone: '',
      category: shop.category || '',
      phone: shop.phone || '',
      email: shop.email || '',
      description: shop.description || '',
      address: shop.address || '',
      location: shop.location || 'Tirur',
      website: shop.website || '',
      hours: shop.hours || '',
      open: shop.open !== false,
    });
    setShopImages(buildInitialShopImages(shop));
    if (shop.coordinates && Number.isFinite(Number(shop.coordinates.lat)) && Number.isFinite(Number(shop.coordinates.lng))) {
      setCoordinates({ lat: Number(shop.coordinates.lat), lng: Number(shop.coordinates.lng) });
      setDetectedPlace(shop.location || '');
    } else {
      setCoordinates(null);
      setDetectedPlace('');
    }
    setLocationError('');
    setShopEditorOpen(true);
    setTab('business');
    setTimeout(() => shopFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  }

  function closeShopEditor() {
    setShopEditorOpen(false);
    setEditingShopId('');
    setShopImages([]);
    setCoordinates(null);
    setDetectedPlace('');
    setLocationError('');
  }

  const detectLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      const msg = 'Automatic location detection is not supported by your browser.';
      setLocationError(msg);
      toast(msg, 'error');
      return;
    }

    setLocating(true);
    setLocationError('');

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        setCoordinates({ lat, lng });

        const geo = await reverseGeocode(lat, lng);
        setLocating(false);

        if (geo) {
          setDetectedPlace(geo.label || `${lat}, ${lng}`);
          setShopDraft((prev) => ({
            ...prev,
            address: geo.address || prev.address,
            location: [geo.city, geo.area].filter(Boolean).join(' · ') || prev.location || 'Tirur',
          }));
          toast('Current shop location detected.', 'success');
        } else {
          setDetectedPlace(`${lat}, ${lng}`);
          toast('GPS coordinates captured. Please verify street address.', 'success');
        }
      },
      (err) => {
        setLocating(false);
        const msg = err?.code === 1
          ? 'Location permission denied. Allow location access or enter the address manually.'
          : 'Unable to detect your location automatically. Please enter the address manually.';
        setLocationError(msg);
        toast(msg, 'error');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }, [toast]);

  async function handleImageFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const remaining = MAX_SHOP_IMAGES - shopImages.length;
    if (remaining <= 0) {
      toast(`You can upload up to ${MAX_SHOP_IMAGES} photos per shop.`, 'error');
      return;
    }
    const toProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      toast(`Only the first ${remaining} image${remaining === 1 ? '' : 's'} were added (max ${MAX_SHOP_IMAGES}).`, 'error');
    }

    setUploadingImages(true);
    try {
      const settled = await Promise.allSettled(toProcess.map((file) => compressShopImage(file)));
      const added = [];
      for (const item of settled) {
        if (item.status === 'fulfilled') added.push(item.value);
        else if (item.reason?.message) toast(item.reason.message, 'error');
      }
      if (added.length > 0) {
        setShopImages((prev) => [...prev, ...added].slice(0, MAX_SHOP_IMAGES));
      }
    } finally {
      setUploadingImages(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function removeShopImage(id) {
    setShopImages((prev) => prev.filter((img) => img.id !== id));
  }

  function makeCoverImage(id) {
    setShopImages((prev) => {
      const idx = prev.findIndex((img) => img.id === id);
      if (idx <= 0) return prev;
      const next = [...prev];
      const [chosen] = next.splice(idx, 1);
      next.unshift(chosen);
      return next;
    });
  }

  async function saveProfile(event) {
    event.preventDefault();
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const body = { ...Object.fromEntries(form.entries()), profileImage };
    try {
      const result = await apiRequest('/shop-owner/profile', { method: 'PATCH', body: JSON.stringify(body) });
      setProfile(result.user);
      setProfileImage(result.user?.profileImage || '');
      updateUser(result.user);
      toast('Profile updated.', 'success');
    } catch (requestError) {
      toast(requestError.message || 'Unable to update profile.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function saveBusiness(event) {
    event.preventDefault();
    if (!editingShopId && limitReached) {
      toast(`Shop limit reached. You can add up to ${shopLimit} shops.`, 'error');
      return;
    }
    setSaving(true);
    try {
      const images = shopImages.map((img) => img.value);
      const mapUrl = coordinates ? `https://www.google.com/maps?q=${coordinates.lat},${coordinates.lng}` : '';
      const payload = {
        ...shopDraft,
        name: shopDraft.name.trim(),
        category: shopDraft.category.trim(),
        phone: shopDraft.phone.trim(),
        email: shopDraft.email.trim(),
        description: shopDraft.description.trim(),
        address: shopDraft.address.trim(),
        location: shopDraft.location.trim(),
        website: shopDraft.website.trim(),
        hours: shopDraft.hours.trim(),
        images,
        logo: images[0] || '',
        coordinates: coordinates || null,
        mapUrl,
      };
      if (!payload.ownerPhone) delete payload.ownerPhone;

      if (editingShopId) {
        await apiRequest(`/shop-owner/businesses/${editingShopId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast('Shop updated and submitted for admin review.', 'success');
      } else {
        await apiRequest('/shop-owner/businesses', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast('New shop added and submitted for admin approval.', 'success');
      }
      closeShopEditor();
      await loadData();
    } catch (requestError) {
      toast(requestError.message || 'Unable to save shop.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function removeBusiness(shop) {
    const ok = await confirm({
      title: 'Delete Business',
      message: `Delete "${shop.name}"? This action cannot be undone.`,
      confirmText: 'Delete',
      tone: 'danger',
    });
    if (!ok) return;
    setSaving(true);
    try {
      await apiRequest(`/shop-owner/businesses/${shop._id}`, { method: 'DELETE' });
      toast(`"${shop.name}" deleted.`, 'success');
      if (editingShopId === shop._id) closeShopEditor();
      await loadData();
    } catch (requestError) {
      toast(requestError.message || 'Unable to delete shop.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function saveJob(event) {
    event.preventDefault();
    setSaving(true);
    const body = {
      ...jobDraft,
      businessId: jobDraft.businessId || businesses[0]?._id || undefined,
      quantity: Number(jobDraft.quantity) || 1,
      skills: jobDraft.skills.split(',').map((skill) => skill.trim()).filter(Boolean),
      closingDate: jobDraft.closingDate || undefined,
    };
    delete body._id;
    try {
      if (editingJob) await apiRequest(`/shop-owner/jobs/${editingJob}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await apiRequest('/shop-owner/jobs', { method: 'POST', body: JSON.stringify(body) });
      toast(editingJob ? 'Job updated and submitted for admin approval.' : 'Job submitted for admin approval.', 'success');
      setEditingJob('');
      setJobDraft({ ...emptyJob, businessId: businesses[0]?._id || '' });
      await loadData();
    } catch (requestError) {
      toast(requestError.message || 'Unable to save job.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function changeApplicationStatus(id, status) {
    try {
      await apiRequest(`/shop-owner/applications/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      setApplications((current) => current.map((application) => application._id === id ? { ...application, status } : application));
      toast('Application status updated.', 'success');
    } catch (requestError) {
      toast(requestError.message || 'Unable to update application.', 'error');
    }
  }

  async function createMembership(event) {
    event.preventDefault();
    if (!businesses.length) {
      setTab('business');
      openCreateShopForm();
      toast('Add at least one shop before applying for Chamber Membership.', 'error');
      return;
    }
    const targetShopId = membershipShopId || businesses[0]?._id;
    setSaving(true);
    try {
      const orderResult = await apiRequest('/shop-owner/membership/payment/order', {
        method: 'POST',
        body: JSON.stringify({ plan: membershipPlan }),
      });
      if (!orderResult.mock) {
        await loadRazorpay();
        const payment = await new Promise((resolve, reject) => {
          const checkout = new window.Razorpay({
            key: orderResult.keyId,
            amount: orderResult.order.amount,
            currency: orderResult.order.currency,
            name: 'Tirur Chamber of Commerce',
            description: `${membershipPlan} membership application`,
            prefill: { name: profile?.name, email: profile?.email, contact: profile?.phone },
            theme: { color: '#7c7ebd' },
            handler: resolve,
            modal: { ondismiss: () => reject(new Error('Payment was cancelled.')) },
          });
          checkout.on('payment.failed', () => reject(new Error('Payment failed. Please try again.')));
          checkout.open();
        });
        await apiRequest('/shop-owner/membership/payment/verify', { method: 'POST', body: JSON.stringify(payment) });
      }
      const result = await apiRequest('/shop-owner/membership', {
        method: 'POST',
        body: JSON.stringify({
          plan: membershipPlan,
          paymentOrderId: orderResult.order.id,
          businessId: targetShopId,
        }),
      });
      setMembership(result.membership);
      toast('Membership application submitted for review.', 'success');
      await loadData();
    } catch (requestError) {
      toast(requestError.message || 'Unable to submit membership application.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function markRead(id) {
    try {
      await apiRequest(`/shop-owner/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((items) => items.map((item) => item._id === id ? { ...item, readAt: new Date().toISOString() } : item));
    } catch (requestError) {
      toast(requestError.message || 'Unable to mark notification as read.', 'error');
    }
  }

  async function markAllRead() {
    try {
      await apiRequest('/shop-owner/notifications/read-all', { method: 'PATCH' });
      setNotifications((items) => items.map((item) => ({ ...item, readAt: item.readAt || new Date().toISOString() })));
    } catch (requestError) {
      toast(requestError.message || 'Unable to update notifications.', 'error');
    }
  }

  async function openCvByPath(path) {
    const preview = window.open('', '_blank');
    if (!preview) { toast('Please allow pop-ups to view candidate CVs.', 'error'); return; }
    preview.document.write('<p style="font-family:sans-serif;padding:24px">Loading CV…</p>');
    try {
      const result = await apiRequest(path);
      const encoded = String(result.cv.file || '').replace(/^data:[^,]+,/, '');
      const binary = atob(encoded);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      const url = URL.createObjectURL(new Blob([bytes], { type: result.cv.fileType || 'application/octet-stream' }));
      preview.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (requestError) {
      preview.close();
      toast(requestError.message || 'Unable to load candidate CV.', 'error');
    }
  }

  const viewCandidateCv = (id) => openCvByPath(`/shop-owner/applications/${id}/cv`);
  const viewResumeCv = (id) => openCvByPath(`/resumes/${id}/cv`);

  const unreadCount = notifications.filter((item) => !item.readAt).length;
  const profileUrl = qr?.publicId
    ? `/chamber-member-profile?publicId=${encodeURIComponent(qr.publicId)}`
    : '';

  const tabs = [
    ['overview', '📊 Overview'],
    ['profile', '👤 Profile'],
    ['business', '🏪 My Shops'],
    ['jobs', '💼 Jobs'],
    ['applications', '📝 Applicants'],
    ['resumes', '📄 Candidate CVs'],
    ['membership', '🎖️ Membership'],
    ...(isChamberMember ? [
      ['qr', '▦ QR Identity'],
      ['members', '👥 All Members'],
    ] : []),
    ['notifications', unreadCount > 0 ? `🔔 Alerts (${unreadCount})` : '🔔 Alerts'],
  ];

  const statCards = [
    ['Shops', businesses.length],
    ['Jobs', summary?.jobs?.total ?? jobs.length],
    ['Applications', summary?.applications ?? applications.length],
    ['Unread alerts', summary?.notifications ?? unreadCount],
    ...(isChamberMember ? [
      ['Membership number', membership?.membershipNumber || 'Pending'],
      ['QR identity', qr && membership?.status === 'active' ? 'Active' : 'Unavailable'],
    ] : []),
  ];

  const categoryOptions = shopDraft.category && !SHOP_CATEGORIES.includes(shopDraft.category)
    ? [shopDraft.category, ...SHOP_CATEGORIES]
    : SHOP_CATEGORIES;

  const membershipBusinessId = String(membership?.business?._id || membership?.business || '');
  const selectedMembershipShop = businesses.find((s) => s._id === membershipShopId) || businesses[0] || null;
  const showShopForm = shopEditorOpen || businesses.length === 0;
  const mapPreviewUrl = coordinates ? `https://www.google.com/maps?q=${coordinates.lat},${coordinates.lng}` : '';

  return (
    <section className="section">
      <div className="container chamber-dashboard shop-owner-dashboard">
        <header className="chamber-dashboard-heading">
          <div>
            <h1>{isChamberMember ? 'Chamber Member Dashboard' : 'Shop Owner Dashboard'}</h1>
            <p className="text-soft">
              {isChamberMember
                ? 'Manage your shops, job postings, applicants, Chamber membership, verified QR identity, and member directory.'
                : 'Manage your shops, job postings, applicants, and Chamber membership.'}
            </p>
          </div>
          <div className="admin-actions">
            {isChamberMember && qr && membership?.status === 'active' && (
              <button className="btn btn-primary btn-sm" type="button" onClick={() => setIdCardOpen(true)}>
                🪪 Open ID Card
              </button>
            )}
            <button className="btn btn-outline refresh-btn" type="button" onClick={loadData} disabled={loading}>
              <span aria-hidden="true">↻</span>
              <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </div>
        </header>

        <nav className="chamber-dashboard-tabs" aria-label="Shop Owner dashboard sections">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`dash-tab${tab === key ? ' active' : ''}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </nav>

        {error && <div className="alert alert-danger" role="alert">{error}</div>}

        {loading ? (
          <div className="spinner-wrap"><div className="spinner" aria-label="Loading Shop Owner dashboard" /></div>
        ) : (
          <>
            {tab === 'overview' && (
              <div className="chamber-overview-grid">
                {statCards.map(([label, value]) => (
                  <div className="chamber-stat" key={label}>
                    <span>{label}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
                <section className="chamber-panel chamber-overview-summary">
                  <div className="shop-limit-header">
                    <div>
                      <h2>My Shops Summary</h2>
                      <p className="text-soft">
                        {businesses.length === 0
                          ? 'You have not added any shops yet.'
                          : `You have ${businesses.length} shop${businesses.length === 1 ? '' : 's'} listed.`}
                      </p>
                    </div>
                  </div>

                  {businesses.length > 0 && (
                    <div className="shop-mini-list">
                      {businesses.map((shop) => (
                        <div key={shop._id} className="shop-mini-item">
                          <div>
                            <strong>{shop.name}</strong>
                            <span className="text-soft"> · {shop.category}</span>
                          </div>
                          <span className={statusBadgeClass(shop.status)}>{shop.status}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="admin-actions" style={{ marginTop: 14 }}>
                    <button
                      className="btn btn-primary btn-sm"
                      type="button"
                      onClick={openCreateShopForm}
                      disabled={limitReached}
                      title={limitReached ? `Maximum ${shopLimit} shops reached` : 'Add a new shop'}
                    >
                      {limitReached ? `Shop Limit Reached (${shopLimit}/${shopLimit})` : '＋ Add New Shop'}
                    </button>
                    <button className="btn btn-outline btn-sm" type="button" onClick={() => setTab('business')}>
                      Manage Shops
                    </button>
                    <button className="btn btn-outline btn-sm" type="button" onClick={() => setTab('membership')}>
                      Chamber Membership
                    </button>
                    {isChamberMember && (
                      <>
                        <button className="btn btn-outline btn-sm" type="button" onClick={() => setTab('qr')}>
                          QR Identity
                        </button>
                        <button
                          className="btn btn-outline btn-sm"
                          type="button"
                          onClick={() => setIdCardOpen(true)}
                          disabled={!qr || membership?.status !== 'active'}
                        >
                          Open ID Card
                        </button>
                      </>
                    )}
                  </div>
                </section>
                {isChamberMember && membership && (
                  <section className="chamber-panel chamber-overview-summary">
                    <h2>Chamber Membership Overview</h2>
                    <p>
                      <strong>{membership.businessName}</strong>
                      <br />
                      <span className="text-soft">
                        Owner: {membership.ownerName || profile?.name || '—'} · {membership.membershipNumber || 'Pending'} · Valid until {dateLabel(membership.membershipExpiryDate)}
                      </span>
                    </p>
                    <div className="admin-actions" style={{ marginTop: 10 }}>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => setTab('membership')}>
                        View Membership
                      </button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => setTab('members')}>
                        All Chamber Members
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setIdCardOpen(true)}
                        disabled={!qr || membership?.status !== 'active'}
                      >
                        Open ID Card
                      </button>
                    </div>
                  </section>
                )}
              </div>
            )}

            {tab === 'profile' && (
              <form className="chamber-panel chamber-form" onSubmit={saveProfile}>
                <h2>Profile</h2>
                <ProfileAvatarUpload
                  value={profileImage}
                  name={profile?.name || ''}
                  onChange={setProfileImage}
                  disabled={saving}
                  label="Profile Photo"
                  helperText="JPG, PNG, or WebP · Max 2 MB"
                />
                <div className="admin-field-row">
                  <label>Name<input name="name" defaultValue={profile?.name || ''} required /></label>
                  <label>Email<input name="email" type="email" defaultValue={profile?.email || ''} required /></label>
                </div>
                <label>Phone<input name="phone" defaultValue={profile?.phone || ''} /></label>
                <button className="btn btn-primary" disabled={saving}>Save profile</button>
              </form>
            )}

            {tab === 'business' && (
              <div className="multi-shop-section">
                {/* Shop Header & Add Button */}
                <section className="chamber-panel shop-limit-banner">
                  <div className="shop-limit-banner-top">
                    <div>
                      <h2 style={{ marginBottom: 0 }}>My Shops</h2>
                    </div>
                    <div className="shop-limit-banner-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={openCreateShopForm}
                        disabled={limitReached}
                      >
                        {limitReached ? 'Limit Reached' : '＋ Add New Shop'}
                      </button>
                    </div>
                  </div>
                </section>

                {/* Existing Shops Cards Grid */}
                {businesses.length > 0 && (
                  <div className="owner-shops-grid">
                    {businesses.map((shop, index) => {
                      const cover = mediaUrl(shop.logo || shop.images?.[0]);
                      const photoCount = Array.isArray(shop.images) && shop.images.length
                        ? shop.images.length
                        : (shop.logo ? 1 : 0);
                      const isMembershipShop = Boolean(
                        membershipBusinessId && membershipBusinessId === String(shop._id)
                        && ['pending', 'active'].includes(membership?.status)
                      );
                      const isBeingEdited = editingShopId === shop._id && shopEditorOpen;

                      return (
                        <article
                          key={shop._id}
                          className={`chamber-panel owner-shop-card${isBeingEdited ? ' is-editing' : ''}`}
                        >
                          <div className="owner-shop-card-top">
                            <div className="owner-shop-thumb">
                              {cover ? (
                                <img src={cover} alt={shop.name} />
                              ) : (
                                <span aria-hidden="true">🏪</span>
                              )}
                              {photoCount > 0 && (
                                <span className="owner-shop-photo-count">📷 {photoCount}</span>
                              )}
                            </div>

                            <div className="owner-shop-heading">
                              <div className="owner-shop-badges">
                                <span className="tag">Shop #{index + 1}</span>
                                <span className={statusBadgeClass(shop.status)}>{shop.status}</span>
                                <span className={`tag ${shop.open !== false ? 'tag-open' : 'tag-closed'}`}>
                                  {shop.open !== false ? 'Open' : 'Closed'}
                                </span>
                                {isMembershipShop && (
                                  <span className="badge badge-accent">🎖️ Chamber Shop</span>
                                )}
                              </div>
                              <h3>{shop.name}</h3>
                              <p className="text-soft">{shop.category}{shop.location ? ` · ${shop.location}` : ''}</p>
                            </div>
                          </div>

                          {shop.status === 'rejected' && shop.rejectionReason && (
                            <div className="alert alert-danger" style={{ margin: '10px 0 0', padding: '8px 12px', fontSize: 12.5 }}>
                              <strong>Rejection reason:</strong> {shop.rejectionReason}
                            </div>
                          )}

                          {shop.description && (
                            <p className="owner-shop-desc">{shop.description}</p>
                          )}

                          <dl className="owner-shop-meta">
                            <div>
                              <dt>Phone</dt>
                              <dd>{shop.phone || '—'}</dd>
                            </div>
                            <div>
                              <dt>Hours</dt>
                              <dd>{shop.hours || 'Not specified'}</dd>
                            </div>
                            <div className="owner-shop-meta-wide">
                              <dt>Address</dt>
                              <dd>
                                {shop.address || '—'}
                                {shop.mapUrl && (
                                  <>
                                    {' · '}
                                    <a href={shop.mapUrl} target="_blank" rel="noopener noreferrer" className="text-brand">
                                      Map Pin ↗
                                    </a>
                                  </>
                                )}
                              </dd>
                            </div>
                          </dl>

                          <div className="owner-shop-actions">
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => openEditShopForm(shop)}
                            >
                              {isBeingEdited ? 'Editing…' : 'Edit Shop'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => {
                                setJobDraft((prev) => ({
                                  ...prev,
                                  businessId: shop._id,
                                  location: prev.location || shop.location || 'Tirur',
                                }));
                                setTab('jobs');
                              }}
                            >
                              Post Job
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => removeBusiness(shop)}
                              disabled={saving || isMembershipShop}
                              title={isMembershipShop ? 'Linked to an active or pending Chamber Membership' : 'Delete this shop'}
                            >
                              Delete
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {/* Add / Edit Shop Form */}
                {showShopForm && (
                  <form
                    ref={shopFormRef}
                    className="chamber-panel chamber-form owner-shop-editor"
                    onSubmit={saveBusiness}
                  >
                    <div className="chamber-panel-heading" style={{ marginBottom: 4 }}>
                      <div>
                        <h2>
                          {editingShopId
                            ? `Edit Shop: ${shopDraft.name || 'Shop'}`
                            : `Add New Shop (Slot ${businesses.length + 1} of ${shopLimit})`}
                        </h2>
                        <p className="text-soft" style={{ margin: 0, fontSize: 13 }}>
                          {editingShopId
                            ? 'Updating shop details resubmits the listing for admin approval.'
                            : 'Complete your shop details, photos, and location below. Submitted listings are reviewed by admin.'}
                        </p>
                      </div>
                      {businesses.length > 0 && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={closeShopEditor}>
                          Cancel
                        </button>
                      )}
                    </div>

                    <div className="admin-field-row">
                      <label>
                        Shop / Business Name *
                        <input
                          value={shopDraft.name}
                          onChange={(e) => setShopDraft({ ...shopDraft, name: e.target.value })}
                          placeholder="e.g. Kerala Bakery — Branch 2"
                          required
                        />
                      </label>
                      <label>
                        Category *
                        <select
                          value={shopDraft.category}
                          onChange={(e) => setShopDraft({ ...shopDraft, category: e.target.value })}
                          required
                        >
                          <option value="">Select a category…</option>
                          {categoryOptions.map((cat) => (
                            <option key={cat} value={cat}>{cat}</option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="admin-field-row">
                      <label>
                        Owner / Contact Name
                        <input
                          value={shopDraft.ownerName}
                          onChange={(e) => setShopDraft({ ...shopDraft, ownerName: e.target.value })}
                          placeholder="Owner or branch manager name"
                        />
                      </label>
                      <label>
                        Shop Phone *
                        <input
                          type="tel"
                          value={shopDraft.phone}
                          onChange={(e) => setShopDraft({ ...shopDraft, phone: e.target.value })}
                          placeholder="e.g. 9400000000"
                          required
                        />
                      </label>
                    </div>

                    <div className="admin-field-row">
                      <label>
                        Shop Email
                        <input
                          type="email"
                          value={shopDraft.email}
                          onChange={(e) => setShopDraft({ ...shopDraft, email: e.target.value })}
                          placeholder="shop@email.com"
                        />
                      </label>
                      <label>
                        Working Hours
                        <input
                          value={shopDraft.hours}
                          onChange={(e) => setShopDraft({ ...shopDraft, hours: e.target.value })}
                          placeholder="e.g. 9:00 AM – 8:30 PM"
                        />
                      </label>
                    </div>

                    <label>
                      Description &amp; Services *
                      <textarea
                        rows={3}
                        value={shopDraft.description}
                        onChange={(e) => setShopDraft({ ...shopDraft, description: e.target.value })}
                        placeholder="Describe your products, services, and specialties"
                        required
                      />
                    </label>

                    {/* Multiple Shop Images */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <strong style={{ fontSize: 13.5, color: 'var(--ink)' }}>Shop Photos</strong>
                        <span className="text-soft" style={{ fontSize: 12 }}>
                          {shopImages.length} / {MAX_SHOP_IMAGES} photos
                        </span>
                      </div>
                      <input
                        ref={fileInputRef}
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
                          aria-label="Upload shop photos"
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
                            {uploadingImages ? 'Processing shop photos…' : 'Click or drag & drop shop photos'}
                          </div>
                          <div className="shop-upload-subtitle">
                            Upload up to {MAX_SHOP_IMAGES} JPG, PNG, or WebP photos. The first photo is used as your shop cover image.
                          </div>
                        </div>
                      )}

                      {shopImages.length > 0 && (
                        <div className="shop-images-grid" role="list" aria-label="Shop photos">
                          {shopImages.map((img, idx) => (
                            <div key={img.id} className={`shop-image-tile${idx === 0 ? ' is-cover' : ''}`} role="listitem">
                              <img src={mediaUrl(img.value)} alt={img.name || `Shop photo ${idx + 1}`} />
                              {idx === 0 ? (
                                <span className="shop-image-badge">Cover</span>
                              ) : (
                                <button
                                  type="button"
                                  className="shop-image-cover-btn"
                                  onClick={() => makeCoverImage(img.id)}
                                >
                                  Set Cover
                                </button>
                              )}
                              <button
                                type="button"
                                className="shop-image-remove-btn"
                                onClick={() => removeShopImage(img.id)}
                                aria-label={`Remove photo ${idx + 1}`}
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

                    {/* GPS Location Detection */}
                    <div className={`biz-location-bar${coordinates ? ' is-detected' : ''}`} style={{ marginBottom: 0 }}>
                      <div className="biz-location-info">
                        <span className="biz-location-pin" aria-hidden="true">{coordinates ? '✅' : '📍'}</span>
                        <div>
                          <strong className="biz-location-title">
                            {locating
                              ? 'Detecting shop GPS location…'
                              : coordinates
                                ? 'GPS Location Pin Attached'
                                : 'Automatic GPS Location'}
                          </strong>
                          <span className="biz-location-sub">
                            {locating
                              ? 'Fetching coordinates and street address…'
                              : coordinates
                                ? `${detectedPlace ? `${detectedPlace} · ` : ''}${coordinates.lat}, ${coordinates.lng}`
                                : 'Detect your current GPS location to attach a Google Maps pin and auto-fill address.'}
                          </span>
                          {coordinates && mapPreviewUrl && (
                            <a
                              href={mapPreviewUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="biz-location-map-link"
                            >
                              Preview pin on Google Maps ↗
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
                          className="btn btn-outline btn-sm"
                          onClick={detectLocation}
                          disabled={locating}
                        >
                          {locating ? 'Detecting…' : coordinates ? '↻ Re-detect' : '📍 Detect Location'}
                        </button>
                        {coordinates && !locating && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => { setCoordinates(null); setDetectedPlace(''); setLocationError(''); }}
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="admin-field-row">
                      <label>
                        Full Shop Address *
                        <input
                          value={shopDraft.address}
                          onChange={(e) => setShopDraft({ ...shopDraft, address: e.target.value })}
                          placeholder="Street, building, landmark, PIN"
                          required
                        />
                      </label>
                      <label>
                        City / Area
                        <input
                          value={shopDraft.location}
                          onChange={(e) => setShopDraft({ ...shopDraft, location: e.target.value })}
                          placeholder="e.g. Tirur · Main Road"
                        />
                      </label>
                    </div>

                    <div className="admin-field-row">
                      <label>
                        Website (optional)
                        <input
                          type="url"
                          value={shopDraft.website}
                          onChange={(e) => setShopDraft({ ...shopDraft, website: e.target.value })}
                          placeholder="https://yourbusiness.com"
                        />
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 22, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={shopDraft.open}
                          onChange={(e) => setShopDraft({ ...shopDraft, open: e.target.checked })}
                          style={{ width: 17, height: 17 }}
                        />
                        <span>Shop is currently open</span>
                      </label>
                    </div>

                    <div className="admin-actions">
                      <button className="btn btn-primary" disabled={saving || uploadingImages || (!editingShopId && limitReached)}>
                        {saving ? 'Saving…' : editingShopId ? 'Update Shop' : 'Add Shop'}
                      </button>
                      {businesses.length > 0 && (
                        <button type="button" className="btn btn-outline" onClick={closeShopEditor} disabled={saving}>
                          Cancel
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>
            )}

            {tab === 'jobs' && (
              <div className="admin-content-grid">
                <form className="form-card admin-editor" onSubmit={saveJob}>
                  <h2>{editingJob ? 'Edit job' : 'Post a job'}</h2>
                  {businesses.length > 0 && (
                    <label>
                      Select Shop
                      <select
                        value={jobDraft.businessId || businesses[0]?._id || ''}
                        onChange={(event) => setJobDraft({ ...jobDraft, businessId: event.target.value })}
                      >
                        {businesses.map((shop) => (
                          <option key={shop._id} value={shop._id}>
                            {shop.name} ({shop.category})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Title
                    <input required value={jobDraft.title} onChange={(event) => setJobDraft({ ...jobDraft, title: event.target.value })} />
                  </label>
                  <div className="admin-field-row">
                    <label>
                      Location
                      <input required value={jobDraft.location} onChange={(event) => setJobDraft({ ...jobDraft, location: event.target.value })} />
                    </label>
                    <label>
                      Type
                      <select value={jobDraft.employmentType} onChange={(event) => setJobDraft({ ...jobDraft, employmentType: event.target.value })}>
                        {['Full-time', 'Part-time', 'Contract', 'Internship'].map((type) => <option key={type}>{type}</option>)}
                      </select>
                    </label>
                  </div>
                  <label>
                    Description
                    <textarea required value={jobDraft.description} onChange={(event) => setJobDraft({ ...jobDraft, description: event.target.value })} />
                  </label>
                  <label>
                    Requirements
                    <textarea value={jobDraft.requirements} onChange={(event) => setJobDraft({ ...jobDraft, requirements: event.target.value })} />
                  </label>
                  <div className="admin-field-row">
                    <label>
                      Category
                      <input value={jobDraft.category} onChange={(event) => setJobDraft({ ...jobDraft, category: event.target.value })} />
                    </label>
                    <label>
                      Salary
                      <input value={jobDraft.salary} onChange={(event) => setJobDraft({ ...jobDraft, salary: event.target.value })} />
                    </label>
                  </div>
                  <div className="admin-field-row">
                    <label>
                      Skills
                      <input value={jobDraft.skills} onChange={(event) => setJobDraft({ ...jobDraft, skills: event.target.value })} />
                    </label>
                    <label>
                      Vacancies
                      <input type="number" min="1" value={jobDraft.quantity} onChange={(event) => setJobDraft({ ...jobDraft, quantity: event.target.value })} />
                    </label>
                  </div>
                  <div className="admin-field-row">
                    <label>
                      Experience
                      <input value={jobDraft.experience} onChange={(event) => setJobDraft({ ...jobDraft, experience: event.target.value })} />
                    </label>
                    <label>
                      Education
                      <input value={jobDraft.education} onChange={(event) => setJobDraft({ ...jobDraft, education: event.target.value })} />
                    </label>
                  </div>
                  <label>
                    Application method
                    <select value={jobDraft.applicationMethod} onChange={(event) => setJobDraft({ ...jobDraft, applicationMethod: event.target.value })}>
                      <option value="tirur_connect">Apply through Tirur Chamber of Commerce</option>
                      <option value="external">External application</option>
                    </select>
                  </label>
                  {jobDraft.applicationMethod === 'external' && (
                    <label>
                      Application URL
                      <input required type="url" value={jobDraft.applicationLink} onChange={(event) => setJobDraft({ ...jobDraft, applicationLink: event.target.value })} />
                    </label>
                  )}
                  <label>
                    Closing date
                    <input type="date" value={jobDraft.closingDate} onChange={(event) => setJobDraft({ ...jobDraft, closingDate: event.target.value })} />
                  </label>
                  <div className="admin-actions">
                    <button className="btn btn-primary" disabled={saving}>
                      {editingJob ? 'Update & submit for review' : 'Submit for approval'}
                    </button>
                    {editingJob && (
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => { setEditingJob(''); setJobDraft({ ...emptyJob, businessId: businesses[0]?._id || '' }); }}
                      >
                        Cancel edit
                      </button>
                    )}
                  </div>
                </form>

                <section className="admin-section">
                  <h2>My jobs</h2>
                  <div className="jobseeker-job-list">
                    {jobs.map((job) => (
                      <article className="jobseeker-job" key={job._id}>
                        <div>
                          <h3>{job.title}</h3>
                          <p>
                            <strong>{job.business?.name || job.company || 'Shop'}</strong>
                            {' · '}
                            {job.location} · {job.employmentType} ·{' '}
                            <span className={`status ${job.status === 'published' ? 'active' : job.status === 'rejected' ? 'declined' : 'pending'}`}>
                              {job.status}
                            </span>
                            {job.rejectionReason && (
                              <><br /><small style={{ color: 'var(--danger)' }}>Reason: {job.rejectionReason}</small></>
                            )}
                          </p>
                        </div>
                        <div className="admin-actions">
                          {job.status === 'published' && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={async () => {
                                const ok = await confirm({
                                  title: 'Close Job',
                                  message: `Close "${job.title}"? Applicants will no longer be able to apply.`,
                                  confirmText: 'Close Job',
                                  tone: 'warning',
                                });
                                if (!ok) return;
                                try {
                                  await apiRequest(`/shop-owner/jobs/${job._id}/close`, { method: 'PATCH' });
                                  toast(`"${job.title}" closed.`, 'success');
                                  await loadData();
                                } catch (err) {
                                  toast(err.message || 'Unable to close job.', 'error');
                                }
                              }}
                            >
                              Close
                            </button>
                          )}
                          {job.status !== 'closed' && (
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => {
                                setEditingJob(job._id);
                                setJobDraft({
                                  ...emptyJob,
                                  ...job,
                                  businessId: String(job.business?._id || job.business || businesses[0]?._id || ''),
                                  skills: (job.skills || []).join(', '),
                                  closingDate: job.closingDate ? job.closingDate.slice(0, 10) : '',
                                });
                              }}
                            >
                              Edit
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={async () => {
                              const ok = await confirm({
                                title: 'Delete Job',
                                message: `Delete "${job.title}"? This action cannot be undone.`,
                                confirmText: 'Delete',
                                tone: 'danger',
                              });
                              if (!ok) return;
                              try {
                                await apiRequest(`/shop-owner/jobs/${job._id}`, { method: 'DELETE' });
                                toast(`"${job.title}" deleted.`, 'success');
                                await loadData();
                              } catch (err) {
                                toast(err.message || 'Unable to delete job.', 'error');
                              }
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </article>
                    ))}
                    {!jobs.length && <p className="text-soft">No jobs posted yet.</p>}
                  </div>
                </section>
              </div>
            )}

            {tab === 'applications' && (
              <section className="chamber-panel">
                <h2>Applicants</h2>
                <Table headings={['Candidate', 'Job', 'Education', 'Experience', 'Status', 'Actions']}>
                  {applications.map((application) => (
                    <tr key={application._id}>
                      <td>
                        {application.jobSeeker?.name || 'Candidate'}
                        <small>{application.jobSeeker?.email || application.jobSeeker?.phone || ''}</small>
                      </td>
                      <td>{application.job?.title || '—'}</td>
                      <td>{application.education || '—'}</td>
                      <td>{application.experience || '—'}</td>
                      <td>{application.status}</td>
                      <td className="admin-actions">
                        <select
                          aria-label="Application status"
                          value={application.status}
                          onChange={(event) => changeApplicationStatus(application._id, event.target.value)}
                        >
                          {['submitted', 'eligible', 'shortlisted', 'not_eligible', 'rejected'].map((status) => (
                            <option key={status}>{status}</option>
                          ))}
                        </select>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => viewCandidateCv(application._id)}>
                          View CV
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!applications.length && <EmptyRow columns={6}>No applications yet.</EmptyRow>}
                </Table>
              </section>
            )}

            {tab === 'resumes' && (
              <section className="chamber-panel">
                <h2>Candidate CVs</h2>
                {resumeLoading ? (
                  <div className="spinner-wrap"><div className="spinner" aria-label="Loading candidate CVs" /></div>
                ) : resumeError ? (
                  <div className="alert alert-warning" role="alert">{resumeError} An active, paid Chamber Membership is required.</div>
                ) : (
                  <Table headings={['Candidate', 'Location', 'Education', 'Experience', 'Skills', 'CV']}>
                    {resumes.map((resume) => (
                      <tr key={resume.id}>
                        <td>{resume.name}<small>{resume.email} · {resume.phone}</small></td>
                        <td>{resume.location || '—'}</td>
                        <td>{resume.education || '—'}</td>
                        <td>{resume.experience || '—'}</td>
                        <td>{(resume.skills || []).join(', ') || '—'}</td>
                        <td>
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => viewResumeCv(resume.id)}>
                            {resume.cv?.fileName || 'View CV'}
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!resumes.length && <EmptyRow columns={6}>No candidate CVs found.</EmptyRow>}
                  </Table>
                )}
              </section>
            )}

            {tab === 'membership' && (
              <section className="chamber-panel">
                <h2>Chamber membership</h2>
                {membership ? (
                  <>
                    <dl className="chamber-details">
                      {[
                        ['Shop / Business', membership.businessName],
                        ...(membership.membershipNumber ? [['Membership number', membership.membershipNumber]] : []),
                        ['Plan', membership.plan],
                        ['Status', membership.status],
                        ...(membership.membershipStartDate ? [['Start date', dateLabel(membership.membershipStartDate)]] : []),
                        ['Expires', dateLabel(membership.membershipExpiryDate)],
                      ].map(([label, value]) => (
                        <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>
                      ))}
                    </dl>
                    {membership.status === 'active' && (
                      <div style={{ marginTop: 12 }}>
                        <p className="text-soft">
                          Your active membership enables verified QR identity, Chamber directory access, and candidate CV access.
                        </p>
                        {isChamberMember && qr && (
                          <div className="admin-actions" style={{ marginTop: 10 }}>
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => setIdCardOpen(true)}>
                              Open ID card
                            </button>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setTab('qr')}>
                              View QR identity
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : !businesses.length ? (
                  <>
                    <p className="text-soft">Add at least one shop before applying for paid Chamber Membership.</p>
                    <button type="button" className="btn btn-primary" onClick={openCreateShopForm}>
                      ＋ Add Your First Shop
                    </button>
                  </>
                ) : (
                  <>
                    <p className="chamber-membership-intro">Choose which shop to register for paid Chamber Membership.</p>
                    <form className="chamber-form" onSubmit={createMembership}>
                      <label>
                        Select Shop
                        <select
                          value={membershipShopId || businesses[0]?._id || ''}
                          onChange={(e) => setMembershipShopId(e.target.value)}
                        >
                          {businesses.map((shop) => (
                            <option key={shop._id} value={shop._id}>
                              {shop.name} — {shop.category} ({shop.status})
                            </option>
                          ))}
                        </select>
                      </label>

                      {selectedMembershipShop && (
                        <dl className="chamber-details">
                          {[
                            ['Shop', selectedMembershipShop.name],
                            ['Category', selectedMembershipShop.category],
                            ['Phone', selectedMembershipShop.phone],
                            ['Address', selectedMembershipShop.address],
                          ].map(([label, value]) => (
                            <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>
                          ))}
                        </dl>
                      )}

                      <label>
                        Membership plan
                        <select value={membershipPlan} onChange={(event) => setMembershipPlan(event.target.value)}>
                          <option value="Silver - ₹2,500/yr">Silver · ₹2,500/year</option>
                          <option value="Gold - ₹5,000/yr">Gold · ₹5,000/year</option>
                          <option value="Platinum - ₹10,000/yr">Platinum · ₹10,000/year</option>
                        </select>
                      </label>
                      <p className="chamber-membership-note">
                        Payment will be collected securely before your membership application is sent for review.
                      </p>
                      <button className="btn btn-primary" disabled={saving || !businesses.length}>
                        {saving ? 'Submitting…' : 'Continue to payment'}
                      </button>
                    </form>
                  </>
                )}
              </section>
            )}

            {tab === 'qr' && isChamberMember && (
              <section className="chamber-panel">
                <h2>Verified QR identity</h2>
                {qr && membership?.status === 'active' ? (
                  <>
                    <div className="chamber-qr-card">
                      <img src={qr.imageDataUrl} alt="Chamber membership QR code" />
                      <div>
                        <strong>{membership.businessName}</strong>
                        <p>{membership.membershipNumber || qr.membershipNumber || 'Active Member'}</p>
                        <p className="text-soft">Valid until {dateLabel(membership.membershipExpiryDate)}</p>
                      </div>
                    </div>
                    <div className="admin-actions chamber-qr-actions">
                      <button className="btn btn-primary btn-sm" type="button" onClick={() => setIdCardOpen(true)}>
                        Open ID card
                      </button>
                      <Link className="btn btn-outline btn-sm" to={profileUrl}>
                        View public verification
                      </Link>
                      <a
                        className="btn btn-outline btn-sm"
                        href={qr.imageDataUrl}
                        download={`${qr.membershipNumber || 'chamber-member'}-qr.png`}
                      >
                        Download QR
                      </a>
                    </div>
                  </>
                ) : (
                  <div className="empty-state">
                    <div className="empty-icon">▦</div>
                    <h3>QR identity unavailable</h3>
                    <p>Your QR profile appears after the Chamber approves your membership.</p>
                  </div>
                )}
              </section>
            )}

            {tab === 'members' && isChamberMember && (
              <section className="chamber-panel">
                <h2>Chamber QR Directory</h2>
                <div className="chamber-member-grid">
                  {members.map((member) => (
                    <article className="chamber-member-card" key={member._id}>
                      <div className="chamber-member-identity">
                        {member.logo ? <img src={member.logo} alt="" /> : <span aria-hidden="true">🏪</span>}
                        <div>
                          <h3>{member.businessName}</h3>
                          <p>{member.category || 'Business'}</p>
                        </div>
                      </div>
                      <p>
                        <strong>{member.ownerName || 'Member'}</strong>
                        {member.phone ? ` · ${member.phone}` : ''}
                      </p>
                      <p className="text-soft">
                        {member.membershipNumber || 'Active member'} · Until {dateLabel(member.membershipExpiryDate)}
                      </p>
                      {member.imageDataUrl ? (
                        <img
                          src={member.imageDataUrl}
                          alt={`${member.businessName} QR code`}
                          style={{ width: 120, height: 120, objectFit: 'contain', margin: '8px 0', borderRadius: 8 }}
                        />
                      ) : (
                        <p className="text-soft">QR unavailable</p>
                      )}
                      <div className="admin-actions">
                        <a
                          className="btn btn-outline btn-sm"
                          href={member.qrCode ? `/chamber-member-profile?publicId=${encodeURIComponent(member.qrCode)}` : '#'}
                          target="_blank"
                          rel="noreferrer"
                        >
                          View verification
                        </a>
                        {member.imageDataUrl && (
                          <a
                            className="btn btn-outline btn-sm"
                            href={member.imageDataUrl}
                            download={`${member.membershipNumber || member.businessName}-qr.png`}
                          >
                            Download QR
                          </a>
                        )}
                      </div>
                    </article>
                  ))}
                  {!members.length && <p className="text-soft">No active Chamber members found.</p>}
                </div>
              </section>
            )}

            {tab === 'notifications' && (
              <section className="chamber-panel">
                <div className="chamber-panel-heading">
                  <h2>Notifications</h2>
                  {notifications.some((item) => !item.readAt) && (
                    <button type="button" className="btn btn-outline btn-sm" onClick={markAllRead}>
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="chamber-notifications">
                  {notifications.map((notification) => (
                    <article className={`chamber-notification${notification.readAt ? ' is-read' : ''}`} key={notification._id}>
                      <div>
                        <strong>{notification.message || notification.type}</strong>
                        <small>{dateLabel(notification.createdAt)}</small>
                      </div>
                      {!notification.readAt && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => markRead(notification._id)}>
                          Mark read
                        </button>
                      )}
                    </article>
                  ))}
                  {!notifications.length && <p className="text-soft">No notifications yet.</p>}
                </div>
              </section>
            )}
          </>
        )}
        {idCardOpen && qr && membership?.status === 'active' && (
          <MembershipIdCardModal membership={membership} qr={qr} onClose={() => setIdCardOpen(false)} />
        )}
      </div>
    </section>
  );
}
