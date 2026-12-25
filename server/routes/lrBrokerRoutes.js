const express = require('express');
const { authenticateAny, requireSectionAccess } = require('../middleware/auth');
const { listLRBrokers } = require('../controllers/lrBrokerController');

const router = express.Router();
router.use(authenticateAny);
router.use(requireSectionAccess('lr_management'));
router.get('/', listLRBrokers);
module.exports = router;
