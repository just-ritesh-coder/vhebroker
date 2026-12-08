const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Admin, Employee } = require('../models');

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
          message: accountType === 'employee' ? 'Username/email and password are required' : 'Email and password are required',
          statusCode: 400,
        },
      });
    }

    const cleanLogin = loginValue.toLowerCase().trim();
    const emailRegex = /^\S+@\S+\.\S+$/;
    if (accountType === 'admin' && !emailRegex.test(cleanLogin)) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Please provide a valid email address',
          statusCode: 400,
        },
      });
    }

    // Generic error message to prevent user enumeration
    const invalidCredentialsMessage = 'Invalid email or password';

    if (accountType === 'employee') {
      const employee = await Employee.findOne({ $or: [{ username: cleanLogin }, ...(emailRegex.test(cleanLogin) ? [{ email: cleanLogin }] : [])] }).select('+passwordHash');
      if (!employee || employee.status !== 'active' || !(await bcrypt.compare(password, employee.passwordHash))) {
        return res.status(401).json({ success: false, error: { message: invalidCredentialsMessage, statusCode: 401 } });
      }
      employee.lastLoginAt = new Date();
      await employee.save();
      const token = jwt.sign({ id: employee._id, accountType: 'employee', tokenVersion: employee.tokenVersion || 0 }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '8h' });
      const user = { id: employee._id, name: employee.name, username: employee.username, email: employee.email || '', accountType: 'employee', lastLoginAt: employee.lastLoginAt };
      return res.status(200).json({ success: true, token, user, employee: user });
    }

    // Find admin by email and explicitly select passwordHash
    const admin = await Admin.findOne({ email: cleanLogin }).select('+passwordHash');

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
        role: admin.role,
        lastLoginAt: admin.lastLoginAt,
      },
      user: {
        id: admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        accountType: 'admin',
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
      role: req.admin.role,
      lastLoginAt: req.admin.lastLoginAt,
    },
    user: {
      id: req.admin._id,
      name: req.admin.name,
      email: req.admin.email,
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

module.exports = {
  login,
  getMe,
  logout,
};

