const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const PAGE_WIDTH = 595.275591;
const PAGE_HEIGHT = 841.889764;
// The WeasyPrint source content is scaled to 75% inside the PDF page.
const CONTENT_SCALE = 0.75;
const PLACEHOLDER_X = 278 * CONTENT_SCALE;
const PLACEHOLDER_TOP = 194 * CONTENT_SCALE;
const PLACEHOLDER_WIDTH = 240 * CONTENT_SCALE;
const PLACEHOLDER_HEIGHT = 30 * CONTENT_SCALE;
const TEXT_BASELINE_FROM_TOP = 208 * CONTENT_SCALE;
const TEXT_SIZE = 12 * CONTENT_SCALE;

function requiredPdfPath(pdfPath) {
  const configured = pdfPath || process.env.PROPOSAL_PDF_PATH;
  if (!configured || !String(configured).trim()) {
    throw Object.assign(new Error('PROPOSAL_PDF_PATH is not configured'), { code: 'MISSING_PROPOSAL_PDF_PATH' });
  }
  return path.resolve(String(configured).trim());
}

function sanitizeCompanyName(value) {
  const name = String(value || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (!name) throw Object.assign(new Error('Party company name is required for proposal personalization'), { code: 'MISSING_PARTY_COMPANY_NAME' });
  return name.slice(0, 180);
}

function pdfSafeText(value) {
  // Standard Helvetica supports WinAnsi; preserve supported Latin punctuation and
  // replace unsupported Unicode glyphs rather than failing the entire send.
  return value.replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
}

function fitFontSize(font, value, maxWidth) {
  let size = TEXT_SIZE;
  while (size > 6 && font.widthOfTextAtSize(value, size) > maxWidth) size -= 0.25;
  return size;
}

async function personalizeProposalPdf({ party, pdfPath } = {}) {
  const companyName = sanitizeCompanyName(party?.companyName);
  const resolvedPath = requiredPdfPath(pdfPath);
  let source;
  try {
    source = await fs.promises.readFile(resolvedPath);
  } catch (error) {
    throw Object.assign(new Error('Approved proposal PDF is unavailable'), { code: 'PROPOSAL_PDF_MISSING', cause: error });
  }

  let document;
  try {
    document = await PDFDocument.load(source);
  } catch (error) {
    throw Object.assign(new Error('Approved proposal PDF is invalid or unreadable'), { code: 'PROPOSAL_PDF_INVALID', cause: error });
  }
  const pages = document.getPages();
  if (pages.length < 1) throw Object.assign(new Error('Approved proposal PDF has no pages'), { code: 'PROPOSAL_PDF_INVALID' });

  const page = pages[0];
  const font = await document.embedFont(StandardFonts.Helvetica);
  const displayName = pdfSafeText(companyName);
  const scaleX = page.getWidth() / PAGE_WIDTH;
  const scaleY = page.getHeight() / PAGE_HEIGHT;
  const x = PLACEHOLDER_X * scaleX;
  const maxWidth = PLACEHOLDER_WIDTH * scaleX;
  const fontSize = fitFontSize(font, displayName, maxWidth);
  const coverY = page.getHeight() - ((PLACEHOLDER_TOP + PLACEHOLDER_HEIGHT) * scaleY);
  const textY = page.getHeight() - (TEXT_BASELINE_FROM_TOP * scaleY) - (fontSize * scaleY);

  // The source is a static, searchable text PDF rather than a form. Cover only
  // the placeholder area and paint the sanitized Party name over it.
  page.drawRectangle({ x, y: coverY, width: maxWidth, height: PLACEHOLDER_HEIGHT * scaleY, color: rgb(1, 1, 1), opacity: 1 });
  page.drawText(displayName, { x, y: textY, size: fontSize * scaleY, font, color: rgb(0.05, 0.05, 0.05), maxWidth });
  return Buffer.from(await document.save());
}

module.exports = { personalizeProposalPdf, sanitizeCompanyName };
