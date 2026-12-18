const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { Admin, Employee } = require('../models');

const USERNAME_RE = /^[a-z0-9._-]{3,64}$/;
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const PASSWORD_MIN = 4;
const PASSWORD_MAX = 128;
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function publicAdmin(admin) {
  const source = admin?.toObject ? admin.toObject() : admin;
  return {
    id: source._id,
    name: source.name,
    username: source.username || '',
    email: source.email,
    role: source.role || 'admin',
    isActive: source.isActive !== false,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
    lastLoginAt: source.lastLoginAt || null,
  };
}

function sendValidation(res, details) {
  return res.status(400).json({ success: false, error: { message: 'Validation failed', statusCode: 400, details } });
}

function validId(res, id) {
  if (!mongoose.isValidObjectId(id)) {
    res.status(400).json({ success: false, error: { message: 'Invalid Admin ID format', statusCode: 400 } });
    return false;
  }
  return true;
}

function validateProfile(body = {}) {
  const errors = {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!name) errors.name = 'Admin name is required';
  if (!USERNAME_RE.test(username)) errors.username = 'Username must be 3-64 letters, numbers, dots, underscores or hyphens';
  if (!email || !EMAIL_RE.test(email)) errors.email = 'Enter a valid Admin email address';
  return { errors, value: { name, username, email } };
}

async function usernameTaken(username, id = null) {
  const [admin, employee] = await Promise.all([
    Admin.findOne({ username, ...(id ? { _id: { $ne: id } } : {}) }).select('_id'),
    Employee.findOne({ username }).select('_id'),
  ]);
  return { admin: Boolean(admin), employee: Boolean(employee) };
}

async function emailTaken(email, id = null) {
  const [admin, employee] = await Promise.all([
    Admin.findOne({ email, ...(id ? { _id: { $ne: id } } : {}) }).select('_id'),
    Employee.findOne({ email }).select('_id'),
  ]);
  return Boolean(admin || employee);
}

async function listAdmins(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const query = {};
    if (['active', 'inactive'].includes(String(req.query.status || '').toLowerCase())) query.isActive = req.query.status.toLowerCase() === 'active';
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const regex = new RegExp(escapeRegex(req.query.q.trim()), 'i');
      query.$or = [{ name: regex }, { username: regex }, { email: regex }];
    }
    const [admins, total] = await Promise.all([
      Admin.find(query).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Admin.countDocuments(query),
    ]);
    return res.json({ success: true, data: { admins: admins.map(publicAdmin), total, page, pages: Math.ceil(total / limit) || 1, limit } });
  } catch (error) { return next(error); }
}

async function createAdmin(req, res, next) {
  try {
    const { errors, value } = validateProfile(req.body);
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) errors.password = 'Password must be 4-128 characters';
    if (Object.keys(errors).length) return sendValidation(res, errors);

    const [usernameCollision, hasEmail] = await Promise.all([usernameTaken(value.username), emailTaken(value.email)]);
    if (usernameCollision.admin) return res.status(409).json({ success: false, error: { message: 'Admin username already exists', statusCode: 409 } });
    if (usernameCollision.employee) return res.status(409).json({ success: false, error: { message: 'Admin username conflicts with an Employee username', statusCode: 409 } });
    if (hasEmail) return res.status(409).json({ success: false, error: { message: 'Admin email already exists', statusCode: 409 } });

    const admin = await Admin.create({ ...value, passwordHash: await bcrypt.hash(password, 12), role: 'admin', isActive: true, tokenVersion: 0 });
    return res.status(201).json({ success: true, message: 'Admin account created successfully', data: publicAdmin(admin) });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ success: false, error: { message: 'Admin username or email already exists', statusCode: 409 } });
    return next(error);
  }
}

async function updateAdmin(req, res, next) {
  try {
    if (!validId(res, req.params.id)) return;
    const { errors, value } = validateProfile(req.body);
    if (Object.keys(errors).length) return sendValidation(res, errors);
    if (String(req.params.id) === String(req.admin?._id)) {
      const currentPassword = req.body?.currentPassword;
      if (typeof currentPassword !== 'string' || !currentPassword) return res.status(400).json({ success: false, error: { message: 'Current password is required to change your Admin credentials', statusCode: 400 } });
      const self = await Admin.findById(req.params.id).select('+passwordHash');
      if (!self || !(await bcrypt.compare(currentPassword, self.passwordHash))) return res.status(401).json({ success: false, error: { code: 'INVALID_CURRENT_PASSWORD', message: 'Current password is incorrect', statusCode: 401 } });
    }
    const [usernameCollision, hasEmail] = await Promise.all([usernameTaken(value.username, req.params.id), emailTaken(value.email, req.params.id)]);
    if (usernameCollision.admin) return res.status(409).json({ success: false, error: { message: 'Admin username already exists', statusCode: 409 } });
    if (usernameCollision.employee) return res.status(409).json({ success: false, error: { message: 'Admin username conflicts with an Employee username', statusCode: 409 } });
    if (hasEmail) return res.status(409).json({ success: false, error: { message: 'Admin email already exists', statusCode: 409 } });
    const admin = await Admin.findByIdAndUpdate(req.params.id, value, { returnDocument: 'after', runValidators: true });
    if (!admin) return res.status(404).json({ success: false, error: { message: 'Admin not found', statusCode: 404 } });
    return res.json({ success: true, message: 'Admin account updated successfully', data: publicAdmin(admin) });
  } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ success: false, error: { message: 'Admin username or email already exists', statusCode: 409 } });
    return next(error);
  }
}

async function setAdminStatus(req, res, next) {
  try {
    if (!validId(res, req.params.id)) return;
    if (typeof req.body?.isActive !== 'boolean') return sendValidation(res, { isActive: 'isActive must be true or false' });
    const targetId = String(req.params.id);
    const selfId = String(req.admin._id);
    if (!req.body.isActive && targetId === selfId) return res.status(409).json({ success: false, error: { message: 'You cannot deactivate your own Admin account', statusCode: 409 } });
    if (!req.body.isActive) {
      const activeCount = await Admin.countDocuments({ isActive: true });
      if (activeCount <= 1) return res.status(409).json({ success: false, error: { message: 'At least one active Admin account must remain', statusCode: 409 } });
    }
    const admin = await Admin.findByIdAndUpdate(req.params.id, { isActive: req.body.isActive, $inc: { tokenVersion: 1 } }, { returnDocument: 'after', runValidators: true });
    if (!admin) return res.status(404).json({ success: false, error: { message: 'Admin not found', statusCode: 404 } });
    return res.json({ success: true, message: `Admin ${req.body.isActive ? 'activated' : 'deactivated'} successfully`, data: publicAdmin(admin) });
  } catch (error) { return next(error); }
}

async function resetAdminPassword(req, res, next) {
  try {
    if (!validId(res, req.params.id)) return;
    if (String(req.params.id) === String(req.admin._id)) return res.status(409).json({ success: false, error: { message: 'Use Admin Management to change your own password', statusCode: 409 } });
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) return sendValidation(res, { password: 'Password must be 4-128 characters' });
    const admin = await Admin.findByIdAndUpdate(req.params.id, { passwordHash: await bcrypt.hash(password, 12), $inc: { tokenVersion: 1 } }, { returnDocument: 'after', runValidators: true });
    if (!admin) return res.status(404).json({ success: false, error: { message: 'Admin not found', statusCode: 404 } });
    return res.json({ success: true, message: 'Admin password reset; existing sessions were revoked', data: publicAdmin(admin) });
  } catch (error) { return next(error); }
}

module.exports = { listAdmins, createAdmin, updateAdmin, setAdminStatus, resetAdminPassword, publicAdmin };
