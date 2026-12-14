const express = require('express');
const { authenticateAny, requireAdmin } = require('../middleware/auth');
const { createLoad, listLoads, getLoad, addLoadRemark, updateLoad, updateStatus, markDelivered, getStats } = require('../controllers/loadController');

const router = express.Router();
router.use(authenticateAny);
router.get('/stats', getStats);
router.get('/', listLoads);
router.post('/', createLoad);
router.post('/:id/remarks', addLoadRemark);
router.patch('/:id/delivered', markDelivered);
router.get('/:id', getLoad);
router.patch('/:id', requireAdmin, updateLoad);
router.patch('/:id/status', updateStatus);

module.exports = router;
