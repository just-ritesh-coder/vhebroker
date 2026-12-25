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
  permanentlyDeleteBroker,
} = require('../controllers/brokerController');
const { getBrokerVehicles } = require('../controllers/vehicleController');
const { authenticateAny, requireAdmin, requireBrokerManagement, requireSectionAccess } = require('../middleware/auth');

const router = express.Router();

// Protect all broker routes with admin auth middleware
router.use(authenticateAny);
router.use(requireSectionAccess('broker_management'));

// Stats routes (must be defined before /:id)
router.get('/stats', getBrokerStats);
router.get('/route-stats', getBrokerRouteStats);

// List & Create
router.get('/', getBrokers);
router.post('/', createBroker);

// Single broker operations
router.get('/:id', getBrokerById);
router.get('/:id/vehicles', getBrokerVehicles);
router.delete('/:id/permanent', requireAdmin, permanentlyDeleteBroker);
router.put('/:id', requireBrokerManagement, updateBroker);
router.patch('/:id/status', requireBrokerManagement, updateBrokerStatus);
router.delete('/:id', requireAdmin, archiveBroker);
router.post('/:id/restore', requireAdmin, restoreBroker);

module.exports = router;

