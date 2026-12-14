const express = require('express');
const { authenticateAdmin } = require('../middleware/auth');
const { listAdmins, createAdmin, updateAdmin, setAdminStatus, resetAdminPassword } = require('../controllers/adminController');

const router = express.Router();
router.use(authenticateAdmin);
router.get('/', listAdmins);
router.post('/', createAdmin);
router.put('/:id', updateAdmin);
router.patch('/:id/status', setAdminStatus);
router.patch('/:id/password', resetAdminPassword);

module.exports = router;
