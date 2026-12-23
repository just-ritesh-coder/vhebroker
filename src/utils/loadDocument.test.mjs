import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoadPdf } from '../services/loadPdfService.mjs';
import { getLoadDocumentSections, sanitizeLoadPdfFilename } from './loadDocument.mjs';

const now = new Date('2026-12-13T04:00:00.000Z');
const load = {
  _id: 'private-record-id', lrNumber: 'LR/646:Test', memoNumber: 'VHE/26-27/145', from: 'Bhiwandi & Dock', to: 'Bangalore',
  packageQuantity: 20, weight: 6250, weightUnit: 'KG', consignor: { name: 'Historical Sender', contactNumber: '9876543210' },
  consignee: { name: 'Receiver Pvt Ltd', contactNumber: '9123456789' }, loadingPoint: 'Warehouse 1', unloadingPoint: 'Gate 2',
  vehicleNumber: 'KA-10-A-6789', driverMobile: '9876543210', brokerSnapshot: { name: 'Broker Contact', companyName: 'Old Snapshot Co', mobile: '9123456789' },
  ewayBillNumber: 'EWB-123', ewayBillExpiresAt: '2026-12-14T04:00:00.000Z', status: 'in_transit',
  loadDate: '2026-11-30', loadedAt: '2026-12-01T04:30:00.000Z', history: [{ password: 'never include' }],
};

test('load PDF keeps operational dates without exposing Loaded At or Unloaded At times', async () => {
  const sections = getLoadDocumentSections(load, now);
  const text = sections.flatMap((section) => [section.title, ...section.rows.flat()]).join('\n');
  assert.match(text, /Historical Sender/);
  assert.match(text, /9876543210/);
  assert.match(text, /9123456789/);
  assert.match(text, /Old Snapshot Co/);
  assert.match(text, /EWB-123/);
  assert.match(text, /VHE\/26-27\/145/);
  assert.match(text, /In Transit/);
  assert.match(text, /13 Dec 2026/);
  assert.match(sections.find((section) => section.title === 'Vehicle').rows[0][1], /KA-10-A-6789/);
  assert.deepEqual(sections.find((section) => section.title === 'Operational Dates').rows, [['Load Date', '30 Nov 2026'], ['Loaded At', '1 Dec 2026']]);
  assert.doesNotMatch(text, /Unloaded At|Operational Timing|10:00 am/);
  assert.doesNotMatch(text, /private-record-id|password|undefined|null/);
  const pdf = await createLoadPdf(load, now);
  const buffer = Buffer.from(pdf.output('arraybuffer'));
  assert.ok(buffer.length > 1000);
  assert.equal(buffer.subarray(0, 5).toString(), '%PDF-');
  const output = buffer.toString('latin1');
  assert.match(output, /LR\/646:Test/);
  assert.match(output, /VHE\/26-27\/145/);
  assert.match(output, /Bhiwandi/);
  assert.doesNotMatch(output, /private-record-id|never include/);
});

test('partial load PDF leaves optional fields neutral and still generates', async () => {
  const partial = { lrNumber: '646', from: 'A & B', to: 'C/D', status: 'pending_loading', consignor: { name: 'Manual Party' } };
  const pdf = await createLoadPdf(partial, now);
  assert.ok(Buffer.from(pdf.output('arraybuffer')).length > 1000);
  const sections = getLoadDocumentSections(partial, now);
  assert.deepEqual(sections.find((section) => section.title === 'E-Way Bills').rows, [['E-Way Bills', 'Not Added']]);
  assert.equal(sections.find((section) => section.title === 'Load Reference').rows[1][1], '—');
  assert.ok(sections.flatMap((section) => section.rows.flat()).every((item) => !/undefined|null|Invalid Date/.test(item)));
});

test('custom Broker snapshots print the Load-only name and cleanly omit optional contact', () => {
  const sections = getLoadDocumentSections({
    lrNumber: '650', from: 'Origin', to: 'Destination', status: 'loaded',
    broker: null, brokerSnapshot: { broker: null, name: 'Shree Balaji Transport', companyName: '', mobile: '' },
  }, now);
  const rows = sections.find((section) => section.title === 'Broker').rows;
  assert.deepEqual(rows, [['Broker Name', 'Shree Balaji Transport'], ['Company Name', '\u2014'], ['Contact', '\u2014']]);
  assert.doesNotMatch(JSON.stringify(rows), /undefined|null/);
});

test('long snapshot names wrap into a generated PDF without truncation', async () => {
  const longName = 'Long Transport Company '.repeat(24).trim();
  const longLoad = { lrNumber: '649', from: 'Origin', to: 'Destination', status: 'loaded', brokerSnapshot: { companyName: longName } };
  const sections = getLoadDocumentSections(longLoad, now);
  assert.equal(sections.find((section) => section.title === 'Broker').rows[1][1], longName);
  const pdf = await createLoadPdf(longLoad, now);
  assert.ok(Buffer.from(pdf.output('arraybuffer')).length > 1000);
});

test('historical document uses snapshots when every master reference is dangling', async () => {
  const dangling = {
    lrNumber: 'LR-DANGLING', from: 'Origin', to: 'Destination', status: 'completed',
    broker: '507f1f77bcf86cd799439099',
    brokerSnapshot: { broker: '507f1f77bcf86cd799439099', name: 'Broker Snapshot', companyName: 'Snapshot Logistics', mobile: '9876543210' },
    consignor: { party: '507f1f77bcf86cd799439098', name: 'Sender Snapshot' },
    consignee: { party: '507f1f77bcf86cd799439097', name: 'Receiver Snapshot' },
  };
  const sections = getLoadDocumentSections(dangling, now);
  const text = sections.flatMap((section) => [section.title, ...section.rows.flat()]).join('\n');
  assert.match(text, /Broker Snapshot|Snapshot Logistics/);
  assert.match(text, /Sender Snapshot/);
  assert.match(text, /Receiver Snapshot/);
  assert.doesNotMatch(text, /undefined|null/);
  const pdf = await createLoadPdf(dangling, now);
  assert.ok(Buffer.from(pdf.output('arraybuffer')).length > 1000);
});

test('load PDF filenames sanitize LR and route characters', () => {
  assert.equal(sanitizeLoadPdfFilename(load), 'LR-LR-646-Test-Bhiwandi-Dock-Bangalore.pdf');
  assert.equal(sanitizeLoadPdfFilename({}), 'LR-Load-Origin-Destination.pdf');
});

test('Load document and Print sections render plural points in order and legacy singles cleanly', () => {
  const multiple = getLoadDocumentSections({
    lrNumber: '651', from: 'Origin', to: 'Destination', status: 'loaded',
    loadingPoints: ['Malad', 'Bhiwandi', 'Vashi'], unloadingPoints: ['Medak', 'Hyderabad'],
  }, now);
  const consignor = multiple.find((section) => section.title === 'Consignor');
  const consignee = multiple.find((section) => section.title === 'Consignee');
  assert.deepEqual(consignor.rows.at(-1), ['Loading Points', 'Malad → Bhiwandi → Vashi']);
  assert.deepEqual(consignee.rows.at(-1), ['Unloading Points', 'Medak → Hyderabad']);
  const historical = getLoadDocumentSections({ lrNumber: '652', loadingPoint: 'Old Warehouse', unloadingPoint: 'Old Gate' }, now);
  assert.equal(historical.find((section) => section.title === 'Consignor').rows.at(-1)[1], 'Old Warehouse');
  assert.equal(historical.find((section) => section.title === 'Consignee').rows.at(-1)[1], 'Old Gate');
  const empty = getLoadDocumentSections({ lrNumber: '653', loadingPoint: '', unloadingPoints: [] }, now);
  assert.equal(empty.find((section) => section.title === 'Consignor').rows.at(-1)[1], '—');
  assert.equal(empty.find((section) => section.title === 'Consignee').rows.at(-1)[1], '—');
});

test('Load PDF and Print sections show every E-Way Bill and individual expiry in order', async () => {
  const sections = getLoadDocumentSections({
    lrNumber: '654', status: 'loaded',
    ewayBills: [
      { number: '001234567890', expiryDate: '2026-12-24T18:29:59.999Z' },
      { number: '987654321098', expiryDate: '2026-12-26T18:29:59.999Z' },
    ],
  }, now);
  assert.deepEqual(sections.find((section) => section.title === 'E-Way Bills').rows, [
    ['E-Way Bill 1', '001234567890 - Expiry: 24 Dec 2026'],
    ['E-Way Bill 2', '987654321098 - Expiry: 26 Dec 2026'],
  ]);
  const pdf = await createLoadPdf({ lrNumber: '654', ewayBillNumber: '001234567890', ewayBillExpiresAt: '2026-12-24T18:29:59.999Z' }, now);
  assert.ok(Buffer.from(pdf.output('arraybuffer')).length > 1000);
});
