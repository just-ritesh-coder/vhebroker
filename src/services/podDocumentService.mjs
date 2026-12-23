import { isAndroid } from './platform.mjs';
import { loadService } from './loadService.js';

function safeName(value) { return String(value || 'pod').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 150) || 'pod'; }
export async function openOrDownloadPod(loadId, podId, mode = 'view') {
  const { filename, contentType, contentBase64 } = await loadService.getPodContent(loadId, podId);
  if (isAndroid) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const path = `VHE_POD/${safeName(filename)}`;
    const directory = mode === 'download' ? Directory.Documents : Directory.Cache;
    await Filesystem.writeFile({ path, data: contentBase64, directory, recursive: true });
    const { uri } = await Filesystem.getUri({ path, directory });
    await Share.share({ title: filename, url: uri, dialogTitle: mode === 'download' ? 'Save or share POD' : 'Open POD' });
    return;
  }
  const bytes = Uint8Array.from(atob(contentBase64), (character) => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: contentType }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = mode === 'download' ? safeName(filename) : ''; anchor.target = mode === 'view' ? '_blank' : ''; anchor.rel = 'noopener';
  document.body.append(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
