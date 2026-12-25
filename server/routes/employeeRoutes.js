const express = require('express');
const { authenticateAdmin } = require('../middleware/auth');
const { listEmployees, getEmployee, getEmployeePermissions, updateEmployeePermissions, createEmployee, updateEmployee, updateEmployeeStatus, resetEmployeePassword } = require('../controllers/employeeController');

const router = express.Router();
router.use(authenticateAdmin);
router.get('/', listEmployees);
router.post('/', createEmployee);
router.get('/:id', getEmployee);
router.get('/:id/permissions', getEmployeePermissions);
router.put('/:id/permissions', updateEmployeePermissions);
router.put('/:id', updateEmployee);
router.patch('/:id/status', updateEmployeeStatus);
router.patch('/:id/password', resetEmployeePassword);

module.exports = router;
