const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { Admin, Employee } = require('../models');
const { SECTION_REGISTRY, invalidSectionPermissions, normalizeSectionPermissions } = require('../config/sectionPermissions');

const USERNAME_RE = /^[a-z0-9._-]{3,64}$/;
const EMAIL_RE = /^\S+@\S+\.\S+$/;
const MOBILE_RE = /^[6-9]\d{9}$/;
const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function publicEmployee(employee) {
  const source = employee.toObject ? employee.toObject() : employee;
  return {
    id: source._id,
    name: source.name,
    username: source.username,
    email: source.email || '',
    mobile: source.mobile || '',
    status: source.status,
    canManageBrokers: source.canManageBrokers === true,
    sectionPermissions: normalizeSectionPermissions(source.sectionPermissions),
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
    lastLoginAt: source.lastLoginAt,
    createdBy: source.createdBy || null,
  };
}

async function getEmployeePermissions(req, res, next) {
  try {
    if (!validId(res, req.params.id)) return;
    const employee = await Employee.findById(req.params.id).select('sectionPermissions').lean();
    if (!employee) return res.status(404).json({ success: false, error: { message: 'Employee not found', statusCode: 404 } });
    return res.json({ success: true, data: { sectionPermissions: normalizeSectionPermissions(employee.sectionPermissions), sections: SECTION_REGISTRY } });
  } catch (error) { return next(error); }
}

async function updateEmployeePermissions(req, res, next) {
  try {
    if (!validId(res, req.params.id)) return;
    const invalid = invalidSectionPermissions(req.body?.sectionPermissions);
    if (invalid.length) return sendValidation(res, { sectionPermissions: `Unknown or invalid permission keys: ${invalid.join(', ')}` });
    const nextPermissions = normalizeSectionPermissions(req.body.sectionPermissions);
    const employee = await Employee.findById(req.params.id).select('sectionPermissions');
    if (!employee) return res.status(404).json({ success: false, error: { message: 'Employee not found', statusCode: 404 } });
    const previous = normalizeSectionPermissions(employee.sectionPermissions);
    employee.sectionPermissions = nextPermissions;
    employee.permissionAudit = [...(employee.permissionAudit || []), { changedBy: req.admin._id, previous, next: nextPermissions, changedAt: new Date() }].slice(-50);
    await employee.save();
    return res.json({ success: true, message: 'Employee permissions updated successfully', data: publicEmployee(employee) });
  } catch (error) { return next(error); }
}

function validation(body = {}, { password = false } = {}) {
  const errors = {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const mobile = typeof body.mobile === 'string' ? body.mobile.trim() : '';
  if (!name) errors.name = 'Employee name is required';
  if (!USERNAME_RE.test(username)) errors.username = 'Username must be 3-64 letters, numbers, dots, underscores or hyphens';
  if (email && !EMAIL_RE.test(email)) errors.email = 'Please enter a valid email address';
  if (mobile && !MOBILE_RE.test(mobile)) errors.mobile = 'Enter a valid 10-digit Indian mobile number';
  if (password && (!PASSWORD_RE.test(String(body.password || '')))) errors.password = 'Password must be 8-128 characters and contain a letter and number';
  return { errors, value: { name, username, email: email || undefined, mobile } };
}

function sendValidation(res, details) {
  return res.status(400).json({ success: false, error: { message: 'Validation failed', statusCode: 400, details } });
}

function validId(res, id) {
  if (!mongoose.isValidObjectId(id)) {
    res.status(400).json({ success: false, error: { message: 'Invalid employee ID format', statusCode: 400 } });
    return false;
  }
  return true;
}

async function ensureUnique(value, id = null) {
  const [adminCollision, adminEmailCollision] = await Promise.all([
    Admin.findOne({ username: value.username }).select('_id username'),
    value.email ? Admin.findOne({ email: value.email }).select('_id email') : null,
  ]);
  if (adminCollision || adminEmailCollision) return adminCollision || adminEmailCollision;
  const conditions = [{ username: value.username }];
  if (value.email) conditions.push({ email: value.email });
  const query = { $or: conditions };
  if (id) query._id = { $ne: id };
  return Employee.findOne(query).select('_id username email');
}

async function listEmployees(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const query = {};
    if (['active', 'inactive'].includes(String(req.query.status || '').toLowerCase())) query.status = String(req.query.status).toLowerCase();
    if (typeof req.query.q === 'string' && req.query.q.trim()) {
      const regex = new RegExp(escapeRegex(req.query.q.trim()), 'i');
      query.$or = [{ name: regex }, { username: regex }, { email: regex }, { mobile: regex }];
    }
    const [employees, total] = await Promise.all([
      Employee.find(query).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Employee.countDocuments(query),
    ]);
    return res.json({ success: true, data: { employees: employees.map(publicEmployee), total, page, pages: Math.ceil(total / limit) || 1, limit } });
  } catch (error) { return next(error); }
}

async function getEmployee(req, res, next) {
  try {
    if (!validId(res, req.params.id)) return;
    const employee = await Employee.findById(req.params.id).lean();
    if (!employee) return res.status(404).json({ success: false, error: { message: 'Employee not found', statusCode: 404 } });
    return res.json({ success: true, data: publicEmployee(employee) });
  } catch (error) { return next(error); }
}

async function createEmployee(req, res, next) {
  try {
    const { errors, value } = validation(req.body, { password: true });
    if (!req.body?.password) errors.password = 'Initial password is required';
    if (Object.keys(errors).length) return sendValidation(res, errors);
    if (await ensureUnique(value)) return res.status(409).json({ success: false, error: { message: 'Username or email already exists', statusCode: 409 } });
    if (req.body.canManageBrokers !== undefined && typeof req.body.canManageBrokers !== 'boolean') return sendValidation(res, { canManageBrokers: 'Broker Management permission must be a boolean' });
    const invalidPermissions = req.body?.sectionPermissions === undefined ? [] : invalidSectionPermissions(req.body.sectionPermissions);
    if (invalidPermissions.length) return sendValidation(res, { sectionPermissions: `Unknown or invalid permission keys: ${invalidPermissions.join(', ')}` });
    const employee = await Employee.create({ ...value, canManageBrokers: req.body.canManageBrokers === true, sectionPermissions: normalizeSectionPermissions(req.body?.sectionPermissions), passwordHash: await bcrypt.hash(req.body.password, 12), status: req.body.status === 'inactive' ? 'inactive' : 'active', createdBy: req.admin?._id || null });
    return res.status(201).json({ success: true, message: 'Employee created successfully', data: publicEmployee(employee) });
  } catch (error) { return next(error); }
}

async function updateEmployee(req, res, next) {
  try {
    if (!validId(res, req.params.id)) return;
    const { errors, value } = validation(req.body);
    if (Object.keys(errors).length) return sendValidation(res, errors);
    if (await ensureUnique(value, req.params.id)) return res.status(409).json({ success: false, error: { message: 'Username or email already exists', statusCode: 409 } });
    const update = { ...value };
    if (req.body.canManageBrokers !== undefined) {
      if (typeof req.body.canManageBrokers !== 'boolean') return sendValidation(res, { canManageBrokers: 'Broker Management permission must be a boolean' });
      update.canManageBrokers = req.body.canManageBrokers;
    }
    if (req.body.sectionPermissions !== undefined) {
      const invalidPermissions = invalidSectionPermissions(req.body.sectionPermissions);
      if (invalidPermissions.length) return sendValidation(res, { sectionPermissions: `Unknown or invalid permission keys: ${invalidPermissions.join(', ')}` });
      update.sectionPermissions = normalizeSectionPermissions(req.body.sectionPermissions);
    }
    if (req.body.status !== undefined) {
      if (!['active', 'inactive'].includes(req.body.status)) return sendValidation(res, { status: 'Status must be active or inactive' });
      update.status = req.body.status;
      update.$inc = { tokenVersion: 1 };
    }
    const employee = await Employee.findByIdAndUpdate(req.params.id, update, { returnDocument: 'after', runValidators: true });
    if (!employee) return res.status(404).json({ success: false, error: { message: 'Employee not found', statusCode: 404 } });
    return res.json({ success: true, message: 'Employee updated successfully', data: publicEmployee(employee) });
  } catch (error) { return next(error); }
}

async function updateEmployeeStatus(req, res, next) {
  try {
    if (!validId(res, req.params.id)) return;
    if (!['active', 'inactive'].includes(req.body?.status)) return sendValidation(res, { status: 'Status must be active or inactive' });
    const employee = await Employee.findByIdAndUpdate(req.params.id, { status: req.body.status, $inc: { tokenVersion: 1 } }, { returnDocument: 'after', runValidators: true });
    if (!employee) return res.status(404).json({ success: false, error: { message: 'Employee not found', statusCode: 404 } });
    return res.json({ success: true, message: `Employee ${req.body.status === 'active' ? 'activated' : 'deactivated'} successfully`, data: publicEmployee(employee) });
  } catch (error) { return next(error); }
}

async function resetEmployeePassword(req, res, next) {
  try {
    if (!validId(res, req.params.id)) return;
    const password = String(req.body?.password || '');
    if (!PASSWORD_RE.test(password)) return sendValidation(res, { password: 'Password must be 8-128 characters and contain a letter and number' });
    const employee = await Employee.findByIdAndUpdate(req.params.id, { passwordHash: await bcrypt.hash(password, 12), $inc: { tokenVersion: 1 } }, { returnDocument: 'after', runValidators: true });
    if (!employee) return res.status(404).json({ success: false, error: { message: 'Employee not found', statusCode: 404 } });
    return res.json({ success: true, message: 'Employee password reset successfully', data: publicEmployee(employee) });
  } catch (error) { return next(error); }
}

module.exports = { listEmployees, getEmployee, getEmployeePermissions, updateEmployeePermissions, createEmployee, updateEmployee, updateEmployeeStatus, resetEmployeePassword, publicEmployee };
