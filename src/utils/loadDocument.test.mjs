import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoadPdf } from '../services/loadPdfService.mjs';
import { getLoadDocumentSections, sanitizeLoadPdfFilename } from './loadDocument.mjs';

const now = new Date('2026-12-13T04:00:00.000Z');
const load = {
  _id: 'private-record-id', lrNumber: 'LR/646:Test', from: 'Bhiwandi & Dock', to: 'Bangalore',
  packageQuantity: 20, weight: 6250, weightUnit: 'KG', consignor: { name: 'Historical Sender' },
  consignee: { name: 'Receiver Pvt Ltd' }, loadingPoint: 'Warehouse 1', unloadingPoint: 'Gate 2',
  vehicleNumber: 'KA-10-A-6789', driverMobile: '9876543210', brokerSnapshot: { name: 'Broker Contact', companyName: 'Old Snapshot Co', mobile: '9123456789' },
  ewayBillNumber: 'EWB-123', ewayBillExpiresAt: '2026-12-14T04:00:00.000Z', status: 'in_transit',
  loadedAt: '2026-12-01T04:30:00.000Z', history: [{ password: 'never include' }],
};

test('load PDF content uses stored snapshots and operational fields without internal data', async () => {
  const sections = getLoadDocumentSections(load, now);
  const text = sections.flatMap((section) => [section.title, ...section.rows.flat()]).join('\n');
  assert.match(text, /Historical Sender/);
  assert.match(text, /Old Snapshot Co/);
  assert.match(text, /EWB-123/);
  assert.match(text, /In Transit/);
  assert.match(text, /13 Dec 2026/);
  assert.match(sections.find((section) => section.title === 'Vehicle').rows[0][1], /KA-10-A-6789/);
  assert.match(sections.find((section) => section.title === 'Operational Timing').rows[0][1], /1 Dec 2026, 10:00 am/);
  assert.doesNotMatch(text, /private-record-id|password|undefined|null/);
  const pdf = await createLoadPdf(load, now);
  const buffer = Buffer.from(pdf.output('arraybuffer'));
  assert.ok(buffer.length > 1000);
  assert.equal(buffer.subarray(0, 5).toString(), '%PDF-');
  const output = buffer.toString('latin1');
  assert.match(output, /LR\/646:Test/);
  assert.match(output, /Bhiwandi/);
  assert.doesNotMatch(output, /private-record-id|never include/);
});

test('partial load PDF leaves optional fields neutral and still generates', async () => {
  const partial = { lrNumber: '646', from: 'A & B', to: 'C/D', status: 'pending_loading', consignor: { name: 'Manual Party' } };
  const pdf = await createLoadPdf(partial, now);
  assert.ok(Buffer.from(pdf.output('arraybuffer')).length > 1000);
  const sections = getLoadDocumentSections(partial, now);
  assert.equal(sections.find((section) => section.title === 'E-Way Bill').rows[1][1], 'Not Added');
  assert.ok(sections.flatMap((section) => section.rows.flat()).every((item) => !/undefined|null|Invalid Date/.test(item)));
});

test('long snapshot names wrap into a generated PDF without truncation', async () => {
  const longName = 'Long Transport Company '.repeat(24).trim();
  const longLoad = { lrNumber: '649', from: 'Origin', to: 'Destination', status: 'loaded', brokerSnapshot: { companyName: longName } };
  const sections = getLoadDocumentSections(longLoad, now);
  assert.equal(sections.find((section) => section.title === 'Broker').rows[1][1], longName);
  const pdf = await createLoadPdf(longLoad, now);
  assert.ok(Buffer.from(pdf.output('arraybuffer')).length > 1000);
});

test('load PDF filenames sanitize LR and route characters', () => {
  assert.equal(sanitizeLoadPdfFilename(load), 'LR-LR-646-Test-Bhiwandi-Dock-Bangalore.pdf');
  assert.equal(sanitizeLoadPdfFilename({}), 'LR-Load-Origin-Destination.pdf');
});
