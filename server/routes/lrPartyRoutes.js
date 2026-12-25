const express = require('express');
const { authenticateAny, requireSectionAccess } = require('../middleware/auth');
const { listLRParties } = require('../controllers/lrPartyController');

const router = express.Router();
router.use(authenticateAny);
router.use(requireSectionAccess('lr_management'));
router.get('/', listLRParties);
module.exports = router;
