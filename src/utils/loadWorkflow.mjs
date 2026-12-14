const INDIA = 'Asia/Kolkata';

const LOAD_STATUS_PRESENTATION = Object.freeze({
  pending_loading: { label: 'Pending Loading', badgeClass: 'border border-slate-300 bg-slate-100 text-slate-700', rowClass: 'bg-slate-50/60' },
  loaded: { label: 'Loaded', badgeClass: 'border border-blue-200 bg-blue-50 text-blue-700', rowClass: 'bg-blue-50/30' },
  in_transit: { label: 'In Transit', badgeClass: 'border border-orange-200 bg-orange-50 text-orange-800', rowClass: 'bg-orange-50/30' },
  completed: { label: 'Delivered', badgeClass: 'border border-emerald-200 bg-emerald-50 text-emerald-700', rowClass: 'bg-emerald-50/30' },
});

export function indiaDateTimeDefaults(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const timeParts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: INDIA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${timeParts.hour}:${timeParts.minute}` };
}

export function canMarkLoadDelivered(load) {
  return load?.status === 'in_transit';
}

export function loadRegisterStatus(view) {
  return view === 'delivered' ? 'completed' : 'active';
}

export function loadStatusLabel(status) {
  return loadStatusPresentation(status).label;
}

export function loadStatusPresentation(status) {
  return LOAD_STATUS_PRESENTATION[status] || {
    label: status || 'Unknown',
    badgeClass: 'border border-slate-200 bg-slate-100 text-slate-600',
    rowClass: '',
  };
}
