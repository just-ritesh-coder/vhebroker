import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadToForm, buildLoadEditPayload } from './utils/loadEdit.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const workflow = read('./pages/LoadManagementWorkflow.jsx');
const controller = read('../server/controllers/loadController.js');
const partyController = read('../server/controllers/partyController.js');
const brokerController = read('../server/controllers/brokerController.js');
const vehicleController = read('../server/controllers/vehicleController.js');
const vehicleModel = read('../server/models/Vehicle.js');
const proposalLogModel = read('../server/models/ProposalEmailLog.js');
const quotationModel = read('../server/models/quoteModels.js');

test('Load Details and both registers render snapshot identities without master lookups or links', () => {
  assert.match(workflow, /loadPartiesFromRecord\(load, 'consignor'\)/);
  assert.match(workflow, /loadPartiesFromRecord\(load, 'consignee'\)/);
  assert.match(workflow, /load\.brokerSnapshot\?\.companyName \|\| load\.brokerSnapshot\?\.name/);
  assert.doesNotMatch(workflow, /navigate\([^)]*(broker|party)|<Link[^>]*(broker|party)/i);
  assert.doesNotMatch(controller.slice(controller.indexOf('async function listLoads'), controller.indexOf('async function addLoadRemark')), /populate\(/);
});

test('unrelated Load edits carry historical snapshots and retain dangling reference IDs', () => {
  const load = {
    _id: 'load-id', from: 'A', to: 'B', lrNumber: 'LR-HIST',
    broker: 'missing-broker', brokerSnapshot: { broker: 'missing-broker', name: 'Old Broker', companyName: 'Old Broker Co', mobile: '9876543210' },
    consignor: { party: 'missing-sender', name: 'Old Sender' },
    consignee: { party: 'missing-receiver', name: 'Old Receiver' },
  };
  const form = loadToForm(load);
  const payload = buildLoadEditPayload(form);
  assert.equal(payload.broker, 'missing-broker');
  assert.equal(payload.consignor.party, 'missing-sender');
  assert.equal(payload.consignor.name, 'Old Sender');
  assert.equal(payload.consignee.party, 'missing-receiver');
  assert.equal(payload.consignee.name, 'Old Receiver');
  assert.deepEqual(form.lrBroker, { name: 'Old Broker', contactNumber: '9876543210' });
  assert.match(controller, /currentSnapshot\?\.party/);
  assert.match(controller, /currentLoad\?\.broker \|\| currentLoad\?\.brokerSnapshot\?\.broker/);
});

test('ProposalEmailLog API history is stored and retrieved without Party population', () => {
  assert.match(proposalLogModel, /party: \{ type: mongoose\.Schema\.Types\.ObjectId, ref: 'Party'/);
  assert.match(proposalLogModel, /recipientEmail: \{ type: String/);
  assert.match(proposalLogModel, /recipientEmails:[\s\S]*default: \[\]/);
  const getLogs = partyController.slice(partyController.indexOf('async function getPartyEmailLogs'), partyController.indexOf('async function sendPartyProposal'));
  assert.match(getLogs, /ProposalEmailLog\.find\(query\)\.sort/);
  assert.doesNotMatch(getLogs, /populate\(|Party\.findById/);
});

test('master deletion preserves non-force blockers and only force-cleans Broker-owned Vehicle configuration', () => {
  const partyDelete = partyController.slice(partyController.indexOf('async function permanentlyDeleteParty'), partyController.indexOf('module.exports'));
  const brokerDelete = brokerController.slice(brokerController.indexOf('const permanentlyDeleteBroker'), brokerController.indexOf('module.exports'));
  assert.match(partyDelete, /Load\.countDocuments/);
  assert.match(partyDelete, /ProposalEmailLog\.countDocuments/);
  assert.match(brokerDelete, /Vehicle\.countDocuments/);
  assert.match(brokerDelete, /Load\.countDocuments/);
  assert.doesNotMatch(partyDelete, /(?:Load|Vehicle|ProposalEmailLog)\.(?:delete|update)|deleteMany/);
  assert.match(brokerDelete, /Vehicle\.deleteMany\(\{ broker: broker\._id \}\)/);
  assert.doesNotMatch(brokerDelete, /Load\.(?:delete|update)|Load\.deleteMany|ProposalEmailLog\.(?:delete|update)/);
  assert.match(brokerDelete, /const force = req\.query\?\.force === 'true'/);
});

test('separate Vehicle capability and quotation Customer relationships are identified', () => {
  assert.match(vehicleModel, /broker: \{[\s\S]*ref: 'Broker'/);
  assert.match(quotationModel, /customer: \{ type: mongoose\.Schema\.Types\.ObjectId, ref: 'Customer'/);
  assert.match(vehicleController, /const brokerSummary =/);
  assert.match(vehicleController, /const brokerAvailable = b !== null/);
});
