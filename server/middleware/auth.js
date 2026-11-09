const jwt = require('jsonwebtoken');
const { Admin } = require('../models');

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

    const admin = await Admin.findById(decoded.id);

    if (!admin) {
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
};

