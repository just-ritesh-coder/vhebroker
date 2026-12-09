const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PDFDocument } = require('pdf-lib');
const { personalizeProposalPdf, sanitizeCompanyName } = require('../services/proposalPdfService');

const basePdf = path.resolve(__dirname, '..', 'assets', 'Veer-Hanuman-Express-Proposal.pdf');

test('personalizes the searchable recipient area without modifying the base PDF', async () => {
  const before = fs.readFileSync(basePdf);
  const first = await personalizeProposalPdf({ party: { companyName: 'ABC Logistics Pvt. Ltd.' }, pdfPath: basePdf });
  const second = await personalizeProposalPdf({ party: { companyName: 'North & South LLP' }, pdfPath: basePdf });
  assert.equal(fs.readFileSync(basePdf).equals(before), true);
  assert.notDeepEqual(first, before);
  assert.notDeepEqual(first, second);
  assert.equal((await PDFDocument.load(first)).getPageCount(), 2);
  assert.equal((await PDFDocument.load(second)).getPageCount(), 2);
});

test('company names are sanitized and long names remain renderable', async () => {
  assert.equal(sanitizeCompanyName('  North  &  South LLP  '), 'North & South LLP');
  const output = await personalizeProposalPdf({ party: { companyName: 'A Very Long Logistics Company Name Pvt. Ltd. With Regional Operations Across India' }, pdfPath: basePdf });
  assert.equal((await PDFDocument.load(output)).getPageCount(), 2);
});

test('personalization rejects missing company names, missing files, and corrupt PDFs', async (t) => {
  await assert.rejects(() => personalizeProposalPdf({ party: {}, pdfPath: basePdf }), /company name is required/i);
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vhe-pdf-'));
  t.after(() => fs.rmSync(tempDir, { recursive: true, force: true }));
  await assert.rejects(() => personalizeProposalPdf({ party: { companyName: 'Test Co' }, pdfPath: path.join(tempDir, 'missing.pdf') }), /unavailable/i);
  const corrupt = path.join(tempDir, 'corrupt.pdf');
  fs.writeFileSync(corrupt, 'not a pdf');
  await assert.rejects(() => personalizeProposalPdf({ party: { companyName: 'Test Co' }, pdfPath: corrupt }), /invalid or unreadable/i);
});
