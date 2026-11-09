const express = require('express');
const {
  getBrokers,
  getBrokerStats,
  getBrokerRouteStats,
  getBrokerById,
  createBroker,
  updateBroker,
  updateBrokerStatus,
  archiveBroker,
  restoreBroker,
} = require('../controllers/brokerController');
const { getBrokerVehicles } = require('../controllers/vehicleController');
const { authenticateAdmin } = require('../middleware/auth');

const router = express.Router();

// Protect all broker routes with admin auth middleware
router.use(authenticateAdmin);

// Stats routes (must be defined before /:id)
router.get('/stats', getBrokerStats);
router.get('/route-stats', getBrokerRouteStats);

// List & Create
router.get('/', getBrokers);
router.post('/', createBroker);

// Single broker operations
router.get('/:id', getBrokerById);
router.get('/:id/vehicles', getBrokerVehicles);
router.put('/:id', updateBroker);
router.patch('/:id/status', updateBrokerStatus);
router.delete('/:id', archiveBroker);
router.post('/:id/restore', restoreBroker);

module.exports = router;

