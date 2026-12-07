import { isAndroid } from '../services/platform.mjs';

export async function exportQuotationPdf(quotationNo) {
  if (isAndroid) {
    const element = document.getElementById('pdf-content');
    if (!element) throw new Error('Quotation preview is unavailable.');
    const [{ default: html2canvas }, { jsPDF }, { Filesystem, Directory }, { Share }] = await Promise.all([
      import('html2canvas'), import('jspdf'), import('@capacitor/filesystem'), import('@capacitor/share'),
    ]);
    await document.fonts.ready;
    const originalTransform = element.style.transform;
    const originalZoom = element.style.zoom;
    element.style.transform = 'none';
    element.style.zoom = '1';
    let canvas;
    try {
      canvas = await html2canvas(element, { scale: 2, useCORS: true, backgroundColor: '#ffffff' });
    } finally {
      element.style.transform = originalTransform;
      element.style.zoom = originalZoom;
    }
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const width = pdf.internal.pageSize.getWidth();
    const height = Math.min(pdf.internal.pageSize.getHeight(), canvas.height * width / canvas.width);
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, width, height);
    const fileName = `VHE_Quotation_${quotationNo.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    const path = `VHE_Quotations/${fileName}`;
    try {
      const permission = await Filesystem.checkPermissions();
      if (permission.publicStorage === 'prompt') await Filesystem.requestPermissions();
    } catch {
      // Scoped storage on Android 10+ does not need the legacy permission.
    }
    await Filesystem.writeFile({ path, data: pdf.output('datauristring').split(',')[1], directory: Directory.Documents, recursive: true });
    const { uri } = await Filesystem.getUri({ directory: Directory.Documents, path });
    if ((await Share.canShare()).value) {
      try { await Share.share({ title: 'VHE Quotation', url: uri, dialogTitle: 'Share Quotation' }); } catch { /* Share sheet dismissed. */ }
    }
    return 'PDF saved to Documents/VHE_Quotations';
  }
  if (window.appInfo?.saveQuotationPdf) {
    const result = await window.appInfo.saveQuotationPdf();
    return result.canceled ? '' : `PDF saved to ${result.filePath}`;
  }
  window.print();
  return '';
}
