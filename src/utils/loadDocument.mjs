import { formatIndiaDate, getEwayBillState } from './ewayBill.mjs';

const STATUS_LABELS = {
  pending_loading: 'Pending Loading', loaded: 'Loaded', in_transit: 'In Transit', completed: 'Completed',
};

function value(value) {
  return value === undefined || value === null || String(value).trim() === '' ? '—' : String(value).trim();
}

export function getLoadDocumentSections(load, now = new Date()) {
  const broker = load.brokerSnapshot || {};
  const expiry = getEwayBillState(load.ewayBillNumber, load.ewayBillExpiresAt, now);
  const ewayRows = [['E-Way Bill Number', value(load.ewayBillNumber)]];
  ewayRows.push(['Validity', expiry.state === 'not_added' ? 'Not Added' : expiry.label]);
  if (load.ewayBillExpiresAt) ewayRows.push(['Expiry Date', formatIndiaDate(load.ewayBillExpiresAt)]);

  const operationalDates = [
    ...(load.loadedAt ? [['Load Date', formatIndiaDate(load.loadedAt, { dateStyle: 'medium' })]] : []),
    ...(load.unloadedAt ? [['Delivery Date', formatIndiaDate(load.unloadedAt, { dateStyle: 'medium' })]] : []),
  ];
  return [
    { title: 'Load Reference', rows: [['LR Number', value(load.lrNumber)], ['Memo Number', value(load.memoNumber)]] },
    { title: 'Route', rows: [['From', value(load.from)], ['To', value(load.to)]] },
    { title: 'Goods', rows: [['Package Quantity', load.packageQuantity == null ? '—' : `${load.packageQuantity} packages`], ['Weight', load.weight == null ? '—' : `${load.weight} ${value(load.weightUnit)}`]] },
    { title: 'Consignor', rows: [['Name', value(load.consignor?.name)], ['Contact', value(load.consignor?.contactNumber)], ['Loading Point', value(load.loadingPoint)]] },
    { title: 'Consignee', rows: [['Name', value(load.consignee?.name)], ['Contact', value(load.consignee?.contactNumber)], ['Unloading Point', value(load.unloadingPoint)]] },
    { title: 'Vehicle', rows: [['Vehicle Number', value(load.vehicleNumber)], ['Driver Mobile', value(load.driverMobile)]] },
    { title: 'Broker', rows: [['Broker Name', value(broker.name)], ['Company Name', value(broker.companyName)], ['Contact', value(broker.mobile)]] },
    { title: 'E-Way Bill', rows: ewayRows },
    ...(operationalDates.length ? [{ title: 'Operational Dates', rows: operationalDates }] : []),
    { title: 'Status', rows: [['Current Status', STATUS_LABELS[load.status] || value(load.status)]] },
    { title: 'System', rows: [['Generated', formatIndiaDate(now, { dateStyle: 'medium', timeStyle: 'short' })]] },
  ];
}

export function sanitizeLoadPdfFilename(load) {
  const part = (input, fallback) => String(input || fallback).normalize('NFKD')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36) || fallback;
  return `LR-${part(load.lrNumber, 'Load')}-${part(load.from, 'Origin')}-${part(load.to, 'Destination')}.pdf`;
}
