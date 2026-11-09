const express = require('express');
const { searchRoutes } = require('../controllers/routeSearchController');
const { authenticateAdmin } = require('../middleware/auth');

const router = express.Router();

// Protect route search with admin authentication
router.use(authenticateAdmin);

// GET /api/v1/routes/search
router.get('/search', searchRoutes);

module.exports = router;

