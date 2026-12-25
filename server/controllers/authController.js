const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Admin, Employee } = require('../models');
const { normalizeSectionPermissions } = require('../config/sectionPermissions');

const USERNAME_RE = /^[a-z0-9._-]{3,64}$/;
const MIN_ADMIN_PASSWORD_LENGTH = 4;
const MAX_ADMIN_PASSWORD_LENGTH = 128;

/**
 * POST /api/v1/auth/login
 * Body: { email|identifier, password, accountType: 'admin'|'employee' }
 */
const login = async (req, res, next) => {
  try {
    const { email, identifier, password } = req.body;
    const accountType = req.body?.accountType === 'employee' ? 'employee' : 'admin';
    const loginValue = typeof identifier === 'string' ? identifier : email;

    // Validate presence
    if (!loginValue || !password || typeof loginValue !== 'string' || typeof password !== 'string') {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Username/email and password are required',
          statusCode: 400,
        },
      });
    }

    const cleanLogin = loginValue.toLowerCase().trim();
    const emailRegex = /^\S+@\S+\.\S+$/;
    if (accountType === 'admin' && !emailRegex.test(cleanLogin) && !USERNAME_RE.test(cleanLogin)) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Please provide a valid username or email address',
          statusCode: 400,
        },
      });
    }

    // Generic error message to prevent user enumeration
    const invalidCredentialsMessage = accountType === 'employee' ? 'Invalid email or password' : 'Invalid username/email or password';

    if (accountType === 'employee') {
      const employee = await Employee.findOne({ $or: [{ username: cleanLogin }, ...(emailRegex.test(cleanLogin) ? [{ email: cleanLogin }] : [])] }).select('+passwordHash');
      if (!employee || employee.status !== 'active' || !(await bcrypt.compare(password, employee.passwordHash))) {
        return res.status(401).json({ success: false, error: { message: invalidCredentialsMessage, statusCode: 401 } });
      }
      employee.lastLoginAt = new Date();
      await employee.save();
      const token = jwt.sign({ id: employee._id, accountType: 'employee', tokenVersion: employee.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });
      const user = { id: employee._id, name: employee.name, username: employee.username, email: employee.email || '', accountType: 'employee', canManageBrokers: employee.canManageBrokers === true, sectionPermissions: normalizeSectionPermissions(employee.sectionPermissions), lastLoginAt: employee.lastLoginAt };
      return res.status(200).json({ success: true, token, user, employee: user });
    }

    // Prefer email for legacy Admins; otherwise use the normalized username.
    const adminLookup = emailRegex.test(cleanLogin) ? { email: cleanLogin } : { username: cleanLogin };
    const admin = await Admin.findOne(adminLookup).select('+passwordHash');

    if (!admin) {
      return res.status(401).json({
        success: false,
        error: {
          message: invalidCredentialsMessage,
          statusCode: 401,
        },
      });
    }

    // Reject inactive admins
    if (!admin.isActive) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Account is deactivated. Please contact administrator.',
          statusCode: 401,
        },
      });
    }

    // Compare password with bcrypt
    const isPasswordValid = await bcrypt.compare(password, admin.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        error: {
          message: invalidCredentialsMessage,
          statusCode: 401,
        },
      });
    }

    // Update lastLoginAt
    admin.lastLoginAt = new Date();
    await admin.save();

    // Sign JWT token
    const token = jwt.sign(
      {
        id: admin._id,
        email: admin.email,
        role: admin.role,
        accountType: 'admin',
        tokenVersion: admin.tokenVersion || 0,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: process.env.JWT_EXPIRES_IN || '8h',
      }
    );

    return res.status(200).json({
      success: true,
      token,
      admin: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        username: admin.username || '',
        role: admin.role,
        lastLoginAt: admin.lastLoginAt,
      },
      user: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        username: admin.username || '',
        role: admin.role,
        accountType: 'admin',
        tokenVersion: admin.tokenVersion || 0,
        lastLoginAt: admin.lastLoginAt,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/v1/auth/me (protected)
 */
const getMe = async (req, res) => {
  if (req.identity?.accountType === 'employee') {
    return res.status(200).json({ success: true, user: req.identity, employee: req.identity });
  }
  return res.status(200).json({
    success: true,
    admin: {
      id: req.admin._id,
      name: req.admin.name,
      email: req.admin.email,
      username: req.admin.username || '',
      role: req.admin.role,
      lastLoginAt: req.admin.lastLoginAt,
    },
    user: {
      id: req.admin._id,
      name: req.admin.name,
      email: req.admin.email,
      username: req.admin.username || '',
      role: req.admin.role,
      accountType: 'admin',
      lastLoginAt: req.admin.lastLoginAt,
    },
  });
};

/**
 * POST /api/v1/auth/logout (stateless)
 */
const logout = async (req, res) => {
  return res.status(200).json({
    success: true,
    message: 'Logged out successfully',
  });
};

/**
 * PATCH /api/v1/auth/admin-credentials (Admin only)
 * Requires the current password for every credential change.
 */
const updateAdminCredentials = async (req, res, next) => {
  try {
    const currentPassword = req.body?.currentPassword;
    const hasUsername = Object.prototype.hasOwnProperty.call(req.body || {}, 'username');
    const hasEmail = Object.prototype.hasOwnProperty.call(req.body || {}, 'email');
    const hasNewPassword = Object.prototype.hasOwnProperty.call(req.body || {}, 'newPassword');
    if (typeof currentPassword !== 'string' || !currentPassword || (!hasUsername && !hasEmail && !hasNewPassword)) {
      return res.status(400).json({ success: false, error: { message: 'Current password and at least one new credential are required', statusCode: 400 } });
    }

    const admin = await Admin.findById(req.admin._id).select('+passwordHash');
    if (!admin || !admin.isActive) return res.status(401).json({ success: false, error: { message: 'Admin account is unavailable', statusCode: 401 } });
    if (!(await bcrypt.compare(currentPassword, admin.passwordHash))) {
      return res.status(401).json({ success: false, error: { code: 'INVALID_CURRENT_PASSWORD', message: 'Current password is incorrect', statusCode: 401 } });
    }

    const updates = {};
    if (hasEmail) {
      if (typeof req.body.email !== 'string') return res.status(400).json({ success: false, error: { message: 'A valid Admin email address is required', statusCode: 400 } });
      const email = req.body.email.trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ success: false, error: { message: 'A valid Admin email address is required', statusCode: 400 } });
      const [existingAdminEmail, existingEmployeeEmail] = await Promise.all([
        Admin.findOne({ email, _id: { $ne: admin._id } }).select('_id'),
        Employee.findOne({ email }).select('_id'),
      ]);
      if (existingAdminEmail || existingEmployeeEmail) return res.status(409).json({ success: false, error: { message: 'Email is already in use by another account', statusCode: 409 } });
      updates.email = email;
    }
    if (hasUsername) {
      if (typeof req.body.username !== 'string') return res.status(400).json({ success: false, error: { message: 'Username must be 3-64 letters, numbers, dots, underscores or hyphens', statusCode: 400 } });
      const username = req.body.username.trim().toLowerCase();
      if (!USERNAME_RE.test(username)) return res.status(400).json({ success: false, error: { message: 'Username must be 3-64 letters, numbers, dots, underscores or hyphens', statusCode: 400 } });
      const [existingAdmin, existingEmployee] = await Promise.all([
        Admin.findOne({ username, _id: { $ne: admin._id } }).select('_id'),
        Employee.findOne({ username }).select('_id'),
      ]);
      if (existingAdmin) return res.status(409).json({ success: false, error: { message: 'Username is already in use by another Admin', statusCode: 409 } });
      if (existingEmployee) return res.status(409).json({ success: false, error: { message: 'Username conflicts with an Employee username', statusCode: 409 } });
      updates.username = username;
    }

    if (hasNewPassword) {
      const newPassword = req.body.newPassword;
      if (typeof newPassword !== 'string' || newPassword.length < MIN_ADMIN_PASSWORD_LENGTH || newPassword.length > MAX_ADMIN_PASSWORD_LENGTH) {
        return res.status(400).json({ success: false, error: { message: 'New password must be 4-128 characters', statusCode: 400 } });
      }
      if (newPassword === currentPassword) return res.status(400).json({ success: false, error: { message: 'New password must differ from the current password', statusCode: 400 } });
      updates.passwordHash = await bcrypt.hash(newPassword, 12);
    }

    Object.assign(admin, updates);
    await admin.save();
    const user = { id: admin._id, name: admin.name, email: admin.email, username: admin.username || '', role: admin.role, accountType: 'admin', lastLoginAt: admin.lastLoginAt };
    return res.status(200).json({ success: true, message: 'Admin credentials updated successfully', user });
  } catch (error) {
    if (error?.code === 11000 && (error?.keyPattern?.username || error?.keyPattern?.email)) {
      return res.status(409).json({ success: false, error: { message: error?.keyPattern?.email ? 'Admin email is already in use' : 'Username is already in use', statusCode: 409 } });
    }
    return next(error);
  }
};

module.exports = {
  login,
  getMe,
  logout,
  updateAdminCredentials,
};

