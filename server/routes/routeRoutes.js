const express = require('express');
const { searchRoutes } = require('../controllers/routeSearchController');
const { findRouteBrokers } = require('../controllers/routeEnquiryController');
const { authenticateAny, requireSectionAccess } = require('../middleware/auth');

const router = express.Router();

// Protect route search with admin authentication
router.use(authenticateAny);
router.use(requireSectionAccess('route_enquiry'));

// GET /api/v1/routes/search
router.get('/search', searchRoutes);
router.get('/enquiry', findRouteBrokers);

module.exports = router;

