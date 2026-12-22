const fs = require('node:fs/promises');
const path = require('node:path');

const EMAIL_ATTACHMENT_DIRECTORY = path.resolve(__dirname, '..', 'assets', 'email-attachments');
const EMAIL_ATTACHMENT_ASSETS = Object.freeze({
  companyProfile: Object.freeze({ filename: 'company-profile.pdf', contentType: 'application/pdf' }),
  kycDocuments: Object.freeze({ filename: 'kyc-documents.pdf', contentType: 'application/pdf' }),
  gstCertificate: Object.freeze({ filename: 'gst-certificate.pdf', contentType: 'application/pdf' }),
  udyamCertificate: Object.freeze({ filename: 'udyam-certificate.pdf', contentType: 'application/pdf' }),
  panCard: Object.freeze({ filename: 'pan-card.pdf', contentType: 'application/pdf' }),
  cancelledCheque: Object.freeze({ filename: 'cancelled-cheque.jpeg', contentType: 'image/jpeg' }),
});

function resolveEmailAttachmentAsset(assetKey) {
  const asset = EMAIL_ATTACHMENT_ASSETS[assetKey];
  if (!asset) throw new Error('Unknown email attachment asset');
  const filePath = path.resolve(EMAIL_ATTACHMENT_DIRECTORY, asset.filename);
  if (path.dirname(filePath) !== EMAIL_ATTACHMENT_DIRECTORY) throw new Error('Invalid email attachment asset path');
  return { ...asset, path: filePath };
}

async function verifyEmailAttachmentAssets(assetKeys = Object.keys(EMAIL_ATTACHMENT_ASSETS)) {
  const verified = [];
  for (const assetKey of assetKeys) {
    const asset = resolveEmailAttachmentAsset(assetKey);
    await fs.access(asset.path, fs.constants.R_OK);
    const stat = await fs.stat(asset.path);
    if (!stat.isFile() || stat.size <= 0) throw new Error(`Email attachment is missing or empty: ${asset.filename}`);
    verified.push({ ...asset, size: stat.size });
  }
  return verified;
}

module.exports = {
  EMAIL_ATTACHMENT_ASSETS,
  resolveEmailAttachmentAsset,
  verifyEmailAttachmentAssets,
};
