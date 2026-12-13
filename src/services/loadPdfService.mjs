import { getLoadDocumentSections, sanitizeLoadPdfFilename } from '../utils/loadDocument.mjs';
import { isAndroid } from './platform.mjs';

export async function createLoadPdf(load, now = new Date()) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: false });
  const margin = 18; const pageWidth = pdf.internal.pageSize.getWidth(); const pageHeight = pdf.internal.pageSize.getHeight();
  const contentWidth = pageWidth - margin * 2; let y = 20;
  pdf.setTextColor(15, 35, 82); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(17);
  pdf.text('VEER HANUMAN EXPRESS', margin, y); y += 8;
  pdf.setTextColor(70, 90, 120); pdf.setFontSize(11); pdf.setFont('helvetica', 'normal'); pdf.text('LR / Load Details', margin, y); y += 11;
  pdf.setTextColor(15, 35, 82); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14); pdf.text(`LR Number: ${load.lrNumber || '—'}`, margin, y); y += 8;
  pdf.setDrawColor(205, 215, 230); pdf.line(margin, y, pageWidth - margin, y); y += 7;

  const sections = getLoadDocumentSections(load, now);
  for (const section of sections) {
    if (y + 10 > pageHeight - 18) { pdf.addPage(); y = 18; }
    pdf.setFillColor(240, 244, 250); pdf.roundedRect(margin, y - 4, contentWidth, 7, 1, 1, 'F');
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10); pdf.setTextColor(15, 35, 82); pdf.text(section.title, margin + 2, y + 0.5); y += 8;
    for (const [label, text] of section.rows) {
      const lines = pdf.splitTextToSize(`${label}: ${text}`, contentWidth - 4);
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5); pdf.setTextColor(35, 45, 60);
      for (const line of lines) {
        if (y > pageHeight - 16) { pdf.addPage(); y = 18; }
        pdf.text(line, margin + 2, y); y += 5.2;
      }
      y += 1.5;
    }
    y += 3;
  }

  const pageCount = pdf.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    pdf.setPage(page); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(120, 130, 145);
    pdf.text(`Veer Hanuman Express · LR ${load.lrNumber || '—'}`, margin, pageHeight - 8);
    pdf.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }
  return pdf;
}

export async function saveLoadPdfOnDesktop(pdf, filename, appInfo = globalThis.window?.appInfo) {
  if (!appInfo?.saveLoadPdf) {
    pdf.save(filename);
    return 'Load PDF downloaded.';
  }
  try {
    const data = pdf.output('datauristring').split(',')[1];
    const result = await appInfo.saveLoadPdf(filename, data);
    return result.canceled ? '' : 'Load PDF saved.';
  } catch (error) {
    if (!/No handler registered.*load:savePdf/i.test(String(error?.message || error))) throw error;
    pdf.save(filename);
    return 'Load PDF downloaded.';
  }
}

export async function downloadLoadPdf(load) {
  const pdf = await createLoadPdf(load);
  const filename = sanitizeLoadPdfFilename(load);
  if (isAndroid) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const path = `VHE_Loads/${filename}`;
    await Filesystem.writeFile({ path, data: pdf.output('datauristring').split(',')[1], directory: Directory.Documents, recursive: true });
    const { uri } = await Filesystem.getUri({ directory: Directory.Documents, path });
    if ((await Share.canShare()).value) {
      try { await Share.share({ title: `LR ${load.lrNumber || ''}`, url: uri, dialogTitle: 'Share Load PDF' }); } catch { /* User may dismiss the native share sheet. */ }
    }
    return 'PDF saved to Documents/VHE_Loads';
  }
  return saveLoadPdfOnDesktop(pdf, filename);
}
