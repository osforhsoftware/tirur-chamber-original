const mongoose = require('mongoose');
const Business = require('../models/Business');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { persistUploadedImage, persistUploadedImages } = require('../services/linkedImage');

const publicFields = 'name businessName category description phone email address location zone coordinates mapUrl logo images website ownerName hours open createdAt updatedAt';
const validStatuses = ['pending', 'approved', 'rejected', 'suspended'];
const MAX_SHOPS_PER_OWNER = 20;

const normalizeLocationMeta = (coordinates, mapUrl) => {
  let resolvedCoordinates;
  if (coordinates && typeof coordinates === 'object') {
    const lat = Number(coordinates.lat);
    const lng = Number(coordinates.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      resolvedCoordinates = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
    }
  }
  let resolvedMapUrl = typeof mapUrl === 'string' ? mapUrl.trim() : '';
  if (resolvedMapUrl && !/^https:\/\/\S+$/i.test(resolvedMapUrl)) {
    resolvedMapUrl = '';
  }
  if (!resolvedMapUrl && resolvedCoordinates) {
    resolvedMapUrl = `https://www.google.com/maps?q=${resolvedCoordinates.lat},${resolvedCoordinates.lng}`;
  }
  return { coordinates: resolvedCoordinates, mapUrl: resolvedMapUrl || undefined };
};

const pagination = (query) => {
  const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100);
  return { page, limit, skip: (page - 1) * limit };
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const searchFilter = (search) => {
  if (!search || !search.trim()) return {};
  const expression = new RegExp(escapeRegex(search.trim()), 'i');
  return { $or: [{ name: expression }, { description: expression }, { category: expression }, { address: expression }] };
};

const getApprovedBusinesses = async (req, res) => {
  const { page, limit, skip } = pagination(req.query);
  const filter = { status: 'approved', ...searchFilter(req.query.search) };
  if (req.query.category) filter.category = req.query.category;
  if (req.query.location) filter.location = new RegExp(escapeRegex(req.query.location.trim()), 'i');
  if (req.query.open === 'true' || req.query.open === 'false') filter.open = req.query.open === 'true';
  const [data, total] = await Promise.all([
    Business.find(filter).select(publicFields).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Business.countDocuments(filter),
  ]);
  res.json({ data, pagination: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) } });
};

const getApprovedBusiness = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid business ID.' });
  const business = await Business.findOne({ _id: req.params.id, status: 'approved' }).select(publicFields);
  if (!business) return res.status(404).json({ message: 'Business not found.' });
  res.json({ business });
};

const validateAndPrepareBusiness = async (payload = {}, fallbackOwner = {}) => {
  const {
    name, ownerName, ownerPhone, category, description, phone, email,
    address, location, zone, coordinates, mapUrl, logo, images, website, hours, open = true,
  } = payload;
  const resolvedOwnerPhone = String(ownerPhone || fallbackOwner.phone || '').trim();
  const resolvedName = String(name || '').trim();
  const resolvedPhone = String(phone || '').trim();
  const resolvedAddress = String(address || '').trim();
  const resolvedDescription = String(description || '').trim();

  if (!resolvedName || !resolvedOwnerPhone || !category || !resolvedDescription || !resolvedPhone || !resolvedAddress) {
    const err = new Error('Business name, owner phone, category, description, business phone, and address are required.');
    err.statusCode = 400;
    throw err;
  }
  if (!/^[0-9+\s-]{10,15}$/.test(resolvedOwnerPhone)) {
    const err = new Error('Enter a valid owner phone number.');
    err.statusCode = 400;
    throw err;
  }
  if (!/^[0-9+\s-]{10,15}$/.test(resolvedPhone)) {
    const err = new Error('Enter a valid business phone number.');
    err.statusCode = 400;
    throw err;
  }

  const persistedImages = await persistUploadedImages(images, { maxCount: 8, label: 'Shop image' });
  const persistedLogo = logo ? await persistUploadedImage(logo, 'Business logo') : (persistedImages[0] || '');
  const locationMeta = normalizeLocationMeta(coordinates, mapUrl);

  return {
    name: resolvedName,
    businessName: resolvedName,
    ownerPhone: resolvedOwnerPhone,
    category,
    description: resolvedDescription,
    phone: resolvedPhone,
    email,
    address: resolvedAddress,
    location,
    zone: String(zone || '').trim(),
    ...locationMeta,
    logo: persistedLogo || undefined,
    images: persistedImages,
    website,
    hours,
    open,
    ownerName: ownerName?.trim() || fallbackOwner.name,
    status: 'pending',
  };
};

const notifyAdminsOfNewBusiness = async (business) => {
  try {
    const admins = await User.find({ role: { $in: ['admin', 'super_admin'] } }).select('_id').lean();
    if (admins.length > 0) {
      const notifications = admins.map((admin) => ({
        type: 'new_business_listing',
        message: `New business submission awaiting approval: "${business.name}" (${business.category}) — Phone: ${business.phone}.`,
        recipient: admin._id,
        entityType: 'Business',
        entityId: business._id,
      }));
      await Notification.insertMany(notifications);
    }
  } catch (notifyError) {
    // Notification failure should not block the response
    console.error('Admin notification error:', notifyError.message);
  }
};

const createBusiness = async (req, res) => {
  if (req.user?.userId) {
    const existingCount = await Business.countDocuments({ owner: req.user.userId });
    if (existingCount >= MAX_SHOPS_PER_OWNER) {
      return res.status(409).json({
        message: `Shop limit reached. You can add up to ${MAX_SHOPS_PER_OWNER} shops per account.`,
        limit: MAX_SHOPS_PER_OWNER,
        count: existingCount,
      });
    }
  }

  let prepared;
  try {
    prepared = await validateAndPrepareBusiness(req.body, { name: req.user?.name });
  } catch (err) {
    return res.status(err.statusCode || 400).json({ message: err.message });
  }

  const business = await Business.create({
    ...prepared,
    owner: req.user?.userId,
  });

  await notifyAdminsOfNewBusiness(business);

  const responseBusiness = business.toObject();
  delete responseBusiness.ownerPhone;
  res.status(201).json({ business: responseBusiness, message: 'Business listing submitted for admin approval.' });
};

const getOwnerBusiness = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: 'Invalid business ID.' });
  const business = await Business.findById(req.params.id);
  if (!business) return res.status(404).json({ message: 'Business not found.' });
  if (!business.owner || business.owner.toString() !== req.user.userId.toString()) return res.status(403).json({ message: 'You do not own this business.' });
  res.json({ business });
};

const updateOwnerBusiness = async (req, res) => {
  const business = await getOwnedBusiness(req);
  const allowed = ['name', 'category', 'description', 'phone', 'email', 'address', 'location', 'website', 'hours', 'open'];
  Object.keys(req.body).forEach((key) => { if (allowed.includes(key)) business[key] = req.body[key]; });
  if (req.body.name) business.businessName = String(req.body.name).trim();
  if (req.body.images !== undefined) {
    business.images = await persistUploadedImages(req.body.images, { maxCount: 8, label: 'Shop image' });
    if (!req.body.logo && business.images.length > 0) {
      business.logo = business.images[0];
    }
  }
  if (req.body.logo !== undefined) {
    business.logo = req.body.logo ? await persistUploadedImage(req.body.logo, 'Business logo') : (business.images?.[0] || '');
  }
  if (req.body.coordinates !== undefined || req.body.mapUrl !== undefined) {
    const locationMeta = normalizeLocationMeta(
      req.body.coordinates !== undefined ? req.body.coordinates : business.coordinates,
      req.body.mapUrl !== undefined ? req.body.mapUrl : business.mapUrl,
    );
    business.coordinates = locationMeta.coordinates;
    business.mapUrl = locationMeta.mapUrl || '';
  }
  business.status = 'pending';
  business.rejectionReason = '';
  await business.save();
  res.json({ business });
};

const deleteOwnerBusiness = async (req, res) => {
  const business = await getOwnedBusiness(req);
  await Business.deleteOne({ _id: business._id });
  res.json({ message: 'Business deleted.' });
};

const getOwnedBusiness = async (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    const error = new Error('Invalid business ID.');
    error.statusCode = 400;
    throw error;
  }
  const business = await Business.findById(req.params.id);
  if (!business) {
    const error = new Error('Business not found.');
    error.statusCode = 404;
    throw error;
  }
  if (!business.owner || business.owner.toString() !== req.user.userId.toString()) {
    const error = new Error('You do not own this business.');
    error.statusCode = 403;
    throw error;
  }
  return business;
};

module.exports = {
  getApprovedBusinesses,
  getApprovedBusiness,
  createBusiness,
  getOwnerBusiness,
  updateOwnerBusiness,
  deleteOwnerBusiness,
  validateAndPrepareBusiness,
  notifyAdminsOfNewBusiness,
};
