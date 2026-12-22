import { formatIndiaDate } from './ewayBill.mjs';
import { displayLoadPoints } from './loadPoints.mjs';
import { ewayBillsFromLoad } from './ewayBills.mjs';

const STATUS_LABELS = {
  pending_loading: 'Pending Loading', loaded: 'Loaded', in_transit: 'In Transit', completed: 'Completed',
};

function value(value) {
  return value === undefined || value === null || String(value).trim() === '' ? '—' : String(value).trim();
}

export function getLoadDocumentSections(load, now = new Date()) {
  const broker = load.brokerSnapshot || {};
  const ewayBills = ewayBillsFromLoad(load).filter((bill) => String(bill.number || '').trim());
  const ewayRows = ewayBills.length
    ? ewayBills.map((bill, index) => [`E-Way Bill ${index + 1}`, `${value(bill.number)} - Expiry: ${bill.expiryDate ? formatIndiaDate(bill.expiryDate) : 'Not Set'}`])
    : [['E-Way Bills', 'Not Added']];

  const operationalDates = [
    ...(load.loadedAt ? [['Load Date', formatIndiaDate(load.loadedAt, { dateStyle: 'medium' })]] : []),
    ...(load.unloadedAt ? [['Delivery Date', formatIndiaDate(load.unloadedAt, { dateStyle: 'medium' })]] : []),
  ];
  return [
    { title: 'Load Reference', rows: [['LR Number', value(load.lrNumber)], ['Memo Number', value(load.memoNumber)]] },
    { title: 'Route', rows: [['From', value(load.from)], ['To', value(load.to)]] },
    { title: 'Goods', rows: [['Package Quantity', load.packageQuantity == null ? '—' : `${load.packageQuantity} packages`], ['Weight', load.weight == null ? '—' : `${load.weight} ${value(load.weightUnit)}`]] },
    { title: 'Consignor', rows: [['Name', value(load.consignor?.name)], ['Contact', value(load.consignor?.contactNumber)], ['Loading Points', value(displayLoadPoints(load, 'loadingPoints', 'loadingPoint'))]] },
    { title: 'Consignee', rows: [['Name', value(load.consignee?.name)], ['Contact', value(load.consignee?.contactNumber)], ['Unloading Points', value(displayLoadPoints(load, 'unloadingPoints', 'unloadingPoint'))]] },
    { title: 'Vehicle', rows: [['Vehicle Number', value(load.vehicleNumber)], ['Driver Mobile', value(load.driverMobile)]] },
    { title: 'Broker', rows: [['Broker Name', value(broker.name)], ['Company Name', value(broker.companyName)], ['Contact', value(broker.mobile)]] },
    { title: 'E-Way Bills', rows: ewayRows },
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
