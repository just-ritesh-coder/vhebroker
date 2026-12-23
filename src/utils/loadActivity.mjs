export function loadActivityEntries(history, remarks) {
  const systemEntries = Array.isArray(history) ? history.map((entry, index) => ({
    ...entry,
    kind: 'system',
    activityId: `history:${entry._id || `${entry.event || 'event'}-${entry.at || index}`}`,
    occurredAt: entry.at || null,
  })) : [];
  const remarkEntries = Array.isArray(remarks) ? remarks.map((remark, index) => ({
    ...remark,
    kind: 'remark',
    event: 'remark_added',
    activityId: `remark:${remark._id || remark.requestId || `${remark.createdAt || 'legacy'}-${index}`}`,
    occurredAt: remark.createdAt || null,
  })) : [];

  return [...systemEntries, ...remarkEntries].map((entry, index) => ({ entry, index, time: Date.parse(entry.occurredAt || '') }))
    .sort((left, right) => {
      const leftValid = Number.isFinite(left.time); const rightValid = Number.isFinite(right.time);
      if (leftValid && rightValid) return right.time - left.time || right.index - left.index;
      if (leftValid !== rightValid) return leftValid ? -1 : 1;
      return right.index - left.index;
    }).map(({ entry }) => entry);
}

const ACTION_LABELS = { created: 'Created', edited: 'Edited', marked_loaded: 'Marked Loaded', marked_in_transit: 'Marked In Transit', completed: 'Marked Delivered', marked_delivered: 'Marked Delivered', load_date_corrected: 'Loading Date Corrected', delivery_date_corrected: 'Delivery Date Corrected', pod_uploaded: 'POD Uploaded', pod_deleted: 'POD Deleted' };
export function loadActivityPresentation(item) {
  const legacy = typeof item?.displayText === 'string' ? item.displayText : typeof item?.description === 'string' ? item.description : '';
  let event = String(item?.event || '').trim();
  let displayName = item?.displayName || '';
  let occurredAt = item?.occurredAt || item?.at || null;
  let legacyTime = '';
  if (event && !ACTION_LABELS[event.toLowerCase().replace(/\s+/g, '_')]) {
    const normalizedEvent = event.replace(/[\u00c2\u00e2]·/g, '·').replace(/\s+/g, ' ').trim();
    const match = normalizedEvent.match(/^(.+?)\s+by\s+(.+?)(?:\s+·\s+(.+))?$/i);
    if (match) { event = match[1].trim().toLowerCase().replace(/\s+/g, '_'); displayName = displayName || match[2].trim(); legacyTime = match[3]?.trim() || ''; }
  }
  if (!event && legacy) {
    const normalized = legacy.replace(/[\u00c2\u00e2]·/g, '·').replace(/\s+/g, ' ').trim();
    const match = normalized.match(/^(.+?)\s+by\s+(.+?)(?:\s+·\s+(.+))?$/i);
    if (match) { event = match[1].trim().toLowerCase().replace(/\s+/g, '_'); displayName = displayName || match[2].trim(); legacyTime = match[3]?.trim() || ''; }
    else event = normalized;
  }
  const key = event.toLowerCase().replace(/\s+/g, '_');
  const title = ACTION_LABELS[key] || (event ? event.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Activity');
  const accountType = item?.accountType === 'admin' ? 'Admin' : item?.accountType === 'employee' ? 'Employee' : '';
  return { title, text: item?.kind === 'remark' ? item.text || '' : key.startsWith('pod_') ? item?.podFilename || '' : '', actor: displayName || (item?.userName && typeof item.userName === 'string' ? item.userName : ''), role: accountType, occurredAt, legacyTime, previousValue: item?.previousValue, newValue: item?.newValue };
}
