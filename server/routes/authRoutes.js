const express = require('express');
const rateLimit = require('express-rate-limit');
const { login, getMe, logout, updateAdminCredentials } = require('../controllers/authController');
const { authenticateAny, authenticateAdmin } = require('../middleware/auth');

const router = express.Router();

/**
 * Rate limit on login: max 5 failed attempts per 15 minutes per IP
 */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Limit each IP to 5 failed attempts
  skipSuccessfulRequests: true, // Only count failed attempts (status >= 400)
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      error: {
        message: 'Too many failed login attempts. Please try again after 15 minutes.',
        statusCode: 429,
      },
    });
  },
});

router.post('/login', loginLimiter, login);
router.get('/me', authenticateAny, getMe);
router.patch('/admin-credentials', authenticateAdmin, updateAdminCredentials);
router.post('/logout', logout);

module.exports = router;

