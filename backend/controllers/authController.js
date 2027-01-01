const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const User = require('../models/User');
const Business = require('../models/Business');
const { normalizeAdminPermissions } = require('../middleware/admin');
const { logAdminActivity } = require('../services/adminActivity');
const { validateAndPrepareBusiness, notifyAdminsOfNewBusiness } = require('./businessController');
const { persistUploadedImage } = require('../services/linkedImage');

const MIN_PASSWORD_LENGTH = 8;
const hashResetToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const safeUserResponse = (user) => ({
  id: user._id,
  name: user.name,
  username: user.username,
  email: user.email,
  phone: user.phone,
  role: user.role,
  permissions: normalizeAdminPermissions(user),
  status: user.status,
  isActive: user.isActive !== false,
  zone: user.zone || '',
  profileImage: user.profileImage || '',
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const signToken = (user) =>
  jwt.sign(
    {
      userId: user._id,
      role: user.role,
    },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );

const registerUser = async (req, res) => {
  try {
    const { name, email, phone, password, role, business, profileImage } = req.body;

    if (!name || !email || !phone || !password) {
      return res.status(400).json({ message: 'Name, email, phone, and password are required.' });
    }

    const allowedRoles = ['shop_owner', 'job_seeker'];

    if (role === 'admin' || role === 'chamber_member') {
      return res.status(403).json({ message: 'Admin and Chamber Member accounts cannot be created through public registration. Chamber membership is obtained by applying as a Shop Owner and receiving admin approval.' });
    }

    if (!allowedRoles.includes(role)) {
      return res.status(400).json({
        message: 'Only shop_owner and job_seeker roles are allowed for public registration.',
      });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(409).json({ message: 'A user with this email already exists.' });
    }

    let preparedBusiness = null;
    if (role === 'shop_owner' && business && typeof business === 'object') {
      try {
        preparedBusiness = await validateAndPrepareBusiness(business, { name: String(name).trim(), phone: String(phone).trim() });
      } catch (err) {
        return res.status(err.statusCode || 400).json({ message: err.message });
      }
    }

    let persistedProfileImage = '';
    if (profileImage !== undefined && profileImage !== null && String(profileImage).trim() !== '') {
      try {
        persistedProfileImage = await persistUploadedImage(profileImage, 'Profile image');
      } catch (err) {
        return res.status(err.statusCode || 400).json({ message: err.message });
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const newUser = await User.create({
      name: String(name).trim(),
      email: email.toLowerCase().trim(),
      phone: String(phone).trim(),
      passwordHash,
      role,
      status: 'active',
      profileImage: persistedProfileImage,
    });

    let responseBusiness = null;
    if (preparedBusiness) {
      try {
        const createdBusiness = await Business.create({
          ...preparedBusiness,
          owner: newUser._id,
        });
        await notifyAdminsOfNewBusiness(createdBusiness);
        responseBusiness = createdBusiness.toObject();
        delete responseBusiness.ownerPhone;
      } catch (bizError) {
        await User.deleteOne({ _id: newUser._id }).catch(() => {});
        console.error('Register business creation error:', bizError.message);
        return res.status(400).json({ message: bizError.message || 'Unable to save business details.' });
      }
    }

    const token = signToken(newUser);

    return res.status(201).json({
      message: responseBusiness
        ? 'Account created and business listing submitted for admin approval.'
        : 'User registered successfully.',
      token,
      user: safeUserResponse(newUser),
      ...(responseBusiness ? { business: responseBusiness } : {}),
    });
  } catch (error) {
    console.error('Register error:', error.message);
    return res.status(500).json({ message: 'Registration failed.' });
  }
};

const loginUser = async (req, res) => {
  try {
    const { email, username, usernameOrEmail, login, identifier, password } = req.body;
    const loginInput = String(usernameOrEmail || username || email || login || identifier || '').trim();

    if (!loginInput || !password) {
      return res.status(400).json({ message: 'Username/email and password are required.' });
    }

    const loginLower = loginInput.toLowerCase();
    const user = await User.findOne({
      $or: [
        { email: loginLower },
        { username: loginLower },
      ],
    }).select('+passwordHash');

    if (!user) {
      return res.status(401).json({ message: 'Invalid username, email or password.' });
    }

    if (user.status === 'suspended' || user.status === 'rejected') {
      return res.status(403).json({
        message: `Account is ${user.status}. Please contact the administrator.`,
      });
    }
    if (['admin', 'super_admin'].includes(user.role) && (user.status !== 'active' || user.isActive === false)) {
      return res.status(403).json({ message: 'Admin account is not active. Please contact the Super Admin.' });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Invalid username, email or password.' });
    }

    const token = signToken(user);

    if (['admin', 'super_admin'].includes(user.role)) {
      await logAdminActivity({
        adminId: user._id,
        adminName: user.name,
        section: 'Authentication',
        action: 'LOGIN',
        description: 'Admin logged in.',
        status: 'completed',
      });
    }

    return res.status(200).json({
      message: 'Login successful.',
      token,
      user: safeUserResponse(user),
    });
  } catch (error) {
    console.error('Login error:', error.message);
    return res.status(500).json({ message: 'Login failed.' });
  }
};

const logoutUser = async (req, res) => {
  if (['admin', 'super_admin'].includes(req.user.role)) {
    await logAdminActivity({
      adminId: req.user.userId,
      adminName: req.user.name || 'Admin',
      section: 'Authentication',
      action: 'LOGOUT',
      description: 'Admin logged out.',
      status: 'completed',
    });
  }
  res.json({ message: 'Logged out.' });
};

const getCurrentUser = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select('-passwordHash');

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    return res.status(200).json({ user: safeUserResponse(user) });
  } catch (error) {
    console.error('Get current user error:', error.message);
    return res.status(500).json({ message: 'Unable to fetch current user.' });
  }
};

const changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword) return res.status(400).json({ message: 'Current password and new password are required.' });
  if (newPassword.length < MIN_PASSWORD_LENGTH) return res.status(400).json({ message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.` });

  const user = await User.findById(req.user.userId).select('+passwordHash');
  if (!user) return res.status(404).json({ message: 'User not found.' });
  if (!await bcrypt.compare(currentPassword, user.passwordHash)) return res.status(401).json({ message: 'Current password is incorrect.' });
  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  await user.save();
  res.json({ message: 'Password updated successfully.' });
};

const requestPasswordReset = async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!email) return res.status(400).json({ message: 'Email is required.' });
  const user = await User.findOne({ email });
  const response = { message: 'If an account exists for that email, password reset instructions are ready.' };
  if (!user) return res.json(response);

  const resetToken = crypto.randomBytes(32).toString('hex');
  user.passwordResetTokenHash = hashResetToken(resetToken);
  user.passwordResetExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await user.save();
  response.resetToken = resetToken;
  response.resetUrl = `/reset-password.html?token=${resetToken}`;
  res.json(response);
};

const resetPassword = async (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword) return res.status(400).json({ message: 'Reset token and new password are required.' });
  if (newPassword.length < MIN_PASSWORD_LENGTH) return res.status(400).json({ message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.` });
  const user = await User.findOne({ passwordResetTokenHash: hashResetToken(token), passwordResetExpiresAt: { $gt: new Date() } }).select('+passwordHash +passwordResetTokenHash +passwordResetExpiresAt');
  if (!user) return res.status(400).json({ message: 'This reset link is invalid or expired.' });
  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpiresAt = undefined;
  await user.save();
  res.json({ message: 'Password reset successfully. You can now log in.' });
};

const updateProfileImage = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const raw = req.body?.profileImage;
    if (raw === '' || raw === null) {
      user.profileImage = '';
    } else if (typeof raw === 'string' && raw.trim()) {
      user.profileImage = await persistUploadedImage(raw, 'Profile image');
    } else {
      return res.status(400).json({ message: 'Please provide a profile image or empty value to remove it.' });
    }

    await user.save();
    return res.status(200).json({ message: 'Profile image updated.', user: safeUserResponse(user) });
  } catch (error) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    console.error('Update profile image error:', error.message);
    return res.status(500).json({ message: 'Unable to update profile image.' });
  }
};

module.exports = {
  registerUser,
  loginUser,
  logoutUser,
  getCurrentUser,
  updateProfileImage,
  changePassword,
  requestPasswordReset,
  resetPassword,
};
