const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {
  EMAIL_ATTACHMENT_ASSETS,
  resolveEmailAttachmentAsset,
  verifyEmailAttachmentAssets,
} = require('../utils/emailAttachmentAssets');

test('production email assets resolve from the backend tree with stable names and MIME types', async () => {
  const assets = await verifyEmailAttachmentAssets();
  assert.equal(assets.length, 5);
  assert.deepEqual(assets.map(({ filename, contentType }) => ({ filename, contentType })), [
    { filename: 'company-profile.pdf', contentType: 'application/pdf' },
    { filename: 'gst-certificate.pdf', contentType: 'application/pdf' },
    { filename: 'udyam-certificate.pdf', contentType: 'application/pdf' },
    { filename: 'pan-card.pdf', contentType: 'application/pdf' },
    { filename: 'cancelled-cheque.jpeg', contentType: 'image/jpeg' },
  ]);
  for (const asset of assets) {
    assert.ok(asset.path.startsWith(`${path.resolve(__dirname, '..', 'assets', 'email-attachments')}${path.sep}`));
    assert.ok(asset.size > 0);
  }
});

test('email asset resolver only accepts allow-listed asset keys', () => {
  assert.throws(() => resolveEmailAttachmentAsset('../.env'), /Unknown email attachment asset/);
  assert.equal(Object.keys(EMAIL_ATTACHMENT_ASSETS).length, 5);
});
