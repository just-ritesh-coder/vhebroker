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
const { authenticateAdmin } = require('../middleware/auth');

const router = express.Router();

// Protect all vehicle routes with admin auth
router.use(authenticateAdmin);

// List & Create
router.get('/', getVehicles);
router.post('/', createVehicle);

// Fleet breakdown stats (must be defined before /:id)
router.get('/stats', getVehicleStats);

// Single vehicle operations
router.get('/:id', getVehicleById);
router.put('/:id', updateVehicle);
router.delete('/:id', deleteVehicle);

// Operational and atomic lifecycle patches
router.patch('/:id/quantity', updateVehicleQuantity);
router.patch('/:id/book', bookVehicle);
router.patch('/:id/release', releaseVehicle);
router.patch('/:id/active', toggleVehicleActive);

module.exports = router;

