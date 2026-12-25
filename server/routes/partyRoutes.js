const express = require('express');
const { authenticateAny, requireAdmin, requireSectionAccess } = require('../middleware/auth');
const {
  getParties, getPartyStats, getPartyById, createParty, updateParty, updatePartyStatus, updateProposalAutomation, getPartyEmailLogs, sendPartyProposal, permanentlyDeleteParty, checkPartyDuplicates,
} = require('../controllers/partyController');

const router = express.Router();
router.use(authenticateAny);
router.use(requireSectionAccess('party_management'));
router.get('/stats/summary', getPartyStats);
router.get('/', getParties);
router.post('/check-duplicate', checkPartyDuplicates);
router.post('/', createParty);
router.get('/:id', getPartyById);
router.get('/:id/email-logs', getPartyEmailLogs);
router.post('/:id/send-now', sendPartyProposal);
router.delete('/:id/permanent', requireAdmin, permanentlyDeleteParty);
// Party deletion is not exposed as a business workflow; keep the path admin-gated
// so an employee receives an explicit 403 rather than a misleading mutation result.
router.delete('/:id', requireAdmin, (req, res) => res.status(404).json({ success: false, error: { message: 'Party deletion is not available.', statusCode: 404 } }));
router.put('/:id', requireAdmin, updateParty);
router.patch('/:id/status', requireAdmin, updatePartyStatus);
router.patch('/:id/proposal-automation', requireAdmin, updateProposalAutomation);

module.exports = router;
