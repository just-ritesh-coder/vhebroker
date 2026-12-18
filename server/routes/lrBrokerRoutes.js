const express = require('express');
const { authenticateAny } = require('../middleware/auth');
const { listLRBrokers } = require('../controllers/lrBrokerController');

const router = express.Router();
router.use(authenticateAny);
router.get('/', listLRBrokers);
module.exports = router;
