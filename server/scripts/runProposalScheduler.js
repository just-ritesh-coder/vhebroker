const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { connectDB, closeDB } = require('../config/db');
const { runProposalScheduler } = require('../services/proposalScheduler');
const { ProposalEmailLog } = require('../models');

async function main() {
  if (process.env.PROPOSAL_SCHEDULER_ENABLED !== 'true') {
    console.log('[Proposal Scheduler] Disabled; exiting without database writes or email sends.');
    return;
  }
  if (process.env.PROPOSAL_EMAIL_DRY_RUN !== 'false') {
    console.log('[Proposal Scheduler] Dry-run mode; no emails will be sent.');
  }
  await connectDB();
  const result = await runProposalScheduler({ EmailLogModel: ProposalEmailLog });
  console.log('[Proposal Scheduler] Run complete:', JSON.stringify(result));
}

main().catch((error) => {
  console.error('[Proposal Scheduler] Fatal error:', error.message);
  process.exitCode = 1;
}).finally(async () => {
  await closeDB();
});
