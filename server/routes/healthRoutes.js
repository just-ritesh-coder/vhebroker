const express = require('express');
const router = express.Router();
const { getLive, getReady, getHealth } = require('../controllers/healthController');

router.get('/live', getLive);
router.get('/ready', getReady);
router.get('/health', getHealth);

module.exports = router;

