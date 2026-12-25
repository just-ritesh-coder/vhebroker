const express = require('express');
const { authenticateAny, requireAdmin, requireSectionAccess } = require('../middleware/auth');
const { createLoad, listLoads, getLoad, addLoadRemark, updateLoad, updateStatus, markDelivered, deleteLoad, getStats } = require('../controllers/loadController');
const podController = require('../controllers/podController');

const router = express.Router();
router.use(authenticateAny);
router.use(requireSectionAccess('lr_management'));
router.get('/stats', getStats);
router.get('/', listLoads);
router.post('/', createLoad);
router.post('/:id/remarks', addLoadRemark);
router.post('/:id/pods', express.json({ limit: '7mb', type: 'application/vnd.vhe.pod+json' }), podController.upload);
router.get('/:id/pods/:podId/content', podController.content);
router.delete('/:id/pods/:podId', podController.remove);
router.patch('/:id/delivered', markDelivered);
router.delete('/:id', requireAdmin, deleteLoad);
router.get('/:id', getLoad);
router.patch('/:id', requireAdmin, updateLoad);
router.patch('/:id/status', updateStatus);

module.exports = router;
