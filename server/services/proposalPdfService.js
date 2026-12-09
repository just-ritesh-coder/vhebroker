const fs = require('fs');
const path = require('path');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const PAGE_WIDTH = 595.275591;
const PAGE_HEIGHT = 841.889764;
// Coordinates below are in the rendered page's points. The recipient block is
// split so the original first line remains intact while the company is placed
// on a clean, left-aligned second line.
const FIRST_LINE_PLACEHOLDER_X = 208;
const FIRST_LINE_PLACEHOLDER_Y = 680;
const FIRST_LINE_PLACEHOLDER_WIDTH = 181;
const FIRST_LINE_PLACEHOLDER_HEIGHT = 25;
const RECIPIENT_X = 53;
const RECIPIENT_Y = 655;
const RECIPIENT_WIDTH = 335;
const RECIPIENT_HEIGHT = 27;
const TEXT_BASELINE_Y = 676;
const TEXT_SIZE = 9;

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

function wrapCompanyName(font, value, maxWidth) {
  const words = value.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && font.widthOfTextAtSize(candidate, TEXT_SIZE) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= 2) return lines;
  return [lines[0], lines.slice(1).join(' ')];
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
  const maxWidth = RECIPIENT_WIDTH * scaleX;
  const lines = wrapCompanyName(font, displayName, maxWidth);
  const fontSize = Math.min(...lines.map((line) => fitFontSize(font, line, maxWidth)));

  // The source is a static, searchable text PDF rather than a form. Cover only
  // the placeholder area and paint the sanitized Party name below the first line.
  page.drawRectangle({
    x: FIRST_LINE_PLACEHOLDER_X * scaleX,
    y: FIRST_LINE_PLACEHOLDER_Y * scaleY,
    width: FIRST_LINE_PLACEHOLDER_WIDTH * scaleX,
    height: FIRST_LINE_PLACEHOLDER_HEIGHT * scaleY,
    color: rgb(1, 1, 1),
    opacity: 1,
  });
  page.drawRectangle({
    x: RECIPIENT_X * scaleX,
    y: RECIPIENT_Y * scaleY,
    width: RECIPIENT_WIDTH * scaleX,
    height: RECIPIENT_HEIGHT * scaleY,
    color: rgb(1, 1, 1),
    opacity: 1,
  });
  const lineHeight = fontSize * scaleY + 2;
  lines.forEach((line, index) => {
    page.drawText(line, {
      x: RECIPIENT_X * scaleX,
      y: (TEXT_BASELINE_Y - (index * lineHeight)) * scaleY,
      size: fontSize * scaleY,
      font,
      color: rgb(0.05, 0.05, 0.05),
      maxWidth,
    });
  });
  return Buffer.from(await document.save());
}

module.exports = { personalizeProposalPdf, sanitizeCompanyName };
