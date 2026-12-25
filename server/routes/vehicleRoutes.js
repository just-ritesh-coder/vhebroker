const express = require('express');
const {
  getVehicles,
  getVehicleById,
  getVehicleStats,
  createVehicle,
  updateVehicle,
  updateVehicleQuantity,
  bookVehicle,
  releaseVehicle,
  toggleVehicleActive,
  deleteVehicle,
} = require('../controllers/vehicleController');
const { authenticateAny, requireAdmin, requireBrokerManagement, requireSectionAccess } = require('../middleware/auth');

const router = express.Router();

// Protect all vehicle routes with admin auth
router.use(authenticateAny);
router.use(requireSectionAccess('route_enquiry'));

// List & Create
router.get('/', getVehicles);
router.post('/', requireBrokerManagement, createVehicle);

// Fleet breakdown stats (must be defined before /:id)
router.get('/stats', getVehicleStats);

// Single vehicle operations
router.get('/:id', getVehicleById);
router.put('/:id', requireAdmin, updateVehicle);
router.delete('/:id', requireAdmin, deleteVehicle);

// Operational and atomic lifecycle patches
router.patch('/:id/quantity', requireAdmin, updateVehicleQuantity);
router.patch('/:id/book', requireAdmin, bookVehicle);
router.patch('/:id/release', requireAdmin, releaseVehicle);
router.patch('/:id/active', requireAdmin, toggleVehicleActive);

module.exports = router;

