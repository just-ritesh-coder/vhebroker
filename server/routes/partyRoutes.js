const express = require('express');
const { authenticateAdmin } = require('../middleware/auth');
const {
  getParties, getPartyStats, getPartyById, createParty, updateParty, updatePartyStatus, updateProposalAutomation, getPartyEmailLogs, sendPartyProposal,
} = require('../controllers/partyController');

const router = express.Router();
router.use(authenticateAdmin);
router.get('/stats/summary', getPartyStats);
router.get('/', getParties);
router.post('/', createParty);
router.get('/:id', getPartyById);
router.get('/:id/email-logs', getPartyEmailLogs);
router.post('/:id/send-now', sendPartyProposal);
router.put('/:id', updateParty);
router.patch('/:id/status', updatePartyStatus);
router.patch('/:id/proposal-automation', updateProposalAutomation);

module.exports = router;
