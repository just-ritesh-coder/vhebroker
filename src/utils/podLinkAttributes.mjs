function safeName(value) { return String(value || 'pod').replace(/\\/g, '/').split('/').pop().replace(/[\:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').slice(0, 150) || 'pod'; }

export function podLinkAttributes(mode, filename) {
  if (mode === 'download') return { download: safeName(filename) };
  return { target: '_blank', rel: 'noopener' };
}
