const express = require('express');
const { authenticateAny } = require('../middleware/auth');
const { listLRParties } = require('../controllers/lrPartyController');

const router = express.Router();
router.use(authenticateAny);
router.get('/', listLRParties);
module.exports = router;
