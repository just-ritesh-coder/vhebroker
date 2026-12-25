const jwt = require('jsonwebtoken');
const { Admin, Employee } = require('../models');
const { normalizeSectionPermissions, requireSectionAccess } = require('../config/sectionPermissions');

async function authenticateAny(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return res.status(401).json({ success: false, error: { message: 'Access denied: No token provided or invalid header format', statusCode: 401 } });
    const token = authHeader.split(' ')[1];
    if (!token || !token.trim()) return res.status(401).json({ success: false, error: { message: 'Access denied: Empty token', statusCode: 401 } });
    let decoded;
    try { decoded = jwt.verify(token, process.env.JWT_SECRET); } catch (jwtErr) {
      return res.status(401).json({ success: false, error: { message: jwtErr.name === 'TokenExpiredError' ? 'Session expired: Please log in again' : 'Invalid token: Authentication failed', statusCode: 401 } });
    }
    if (decoded.accountType === 'employee') {
      const employee = await Employee.findById(decoded.id);
      if (!employee || employee.status !== 'active' || Number(decoded.tokenVersion || 0) !== Number(employee.tokenVersion || 0)) return res.status(401).json({ success: false, error: { message: 'Invalid employee session', statusCode: 401 } });
      req.employee = employee;
      req.identity = { id: employee._id, name: employee.name, username: employee.username, email: employee.email || '', accountType: 'employee', canManageBrokers: employee.canManageBrokers === true, sectionPermissions: normalizeSectionPermissions(employee.sectionPermissions), lastLoginAt: employee.lastLoginAt };
      return next();
    }
    const admin = await Admin.findById(decoded.id);
    if (!admin || !admin.isActive || Number(decoded.tokenVersion || 0) !== Number(admin.tokenVersion || 0)) return res.status(401).json({ success: false, error: { message: 'Invalid admin session', statusCode: 401 } });
    req.admin = admin;
    req.identity = { id: admin._id, name: admin.name, email: admin.email, role: admin.role, accountType: 'admin', lastLoginAt: admin.lastLoginAt };
    return next();
  } catch (err) {
    return res.status(500).json({ success: false, error: { message: 'Internal authentication error', statusCode: 500 } });
  }
}

/**
 * Authentication middleware to verify JWT Bearer token and active admin status
 */
const authenticateAdmin = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Access denied: No token provided or invalid header format',
          statusCode: 401,
        },
      });
    }

    const token = authHeader.split(' ')[1];
    if (!token || !token.trim()) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Access denied: Empty token',
          statusCode: 401,
        },
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (jwtErr) {
      if (jwtErr.name === 'TokenExpiredError') {
        return res.status(401).json({
          success: false,
          error: {
            message: 'Session expired: Please log in again',
            statusCode: 401,
          },
        });
      }
      return res.status(401).json({
        success: false,
        error: {
          message: 'Invalid token: Authentication failed',
          statusCode: 401,
        },
      });
    }

    if (decoded.accountType === 'employee') {
      return res.status(403).json({ success: false, error: { message: 'Employee access is not configured for this module.', statusCode: 403 } });
    }

    const admin = await Admin.findById(decoded.id);

    if (!admin || Number(decoded.tokenVersion || 0) !== Number(admin.tokenVersion || 0)) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Account not found or deleted',
          statusCode: 401,
        },
      });
    }

    if (!admin.isActive) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Account is deactivated. Please contact support.',
          statusCode: 401,
        },
      });
    }

    req.admin = admin;
    next();
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: {
        message: 'Internal authentication error',
        statusCode: 500,
      },
    });
  }
};

module.exports = {
  authenticateAdmin,
  authenticateAny,
  requireAdmin: (req, res, next) => {
    if (req.admin) return next();
    return res.status(403).json({ success: false, error: { message: 'Administrator access required.', statusCode: 403 } });
  },
  requireBusinessAccess: (req, res, next) => {
    if (req.admin || req.employee) return next();
    return res.status(403).json({ success: false, error: { message: 'Business module access denied.', statusCode: 403 } });
  },
  requireBrokerManagement: (req, res, next) => {
    if (req.admin) return next();
    if (req.employee?.status === 'active' && (req.employee.canManageBrokers === true || normalizeSectionPermissions(req.employee.sectionPermissions).includes('broker_management'))) return next();
    return res.status(403).json({ success: false, error: { message: 'Broker Management permission is required.', statusCode: 403 } });
  },
  requireSectionAccess,
};

