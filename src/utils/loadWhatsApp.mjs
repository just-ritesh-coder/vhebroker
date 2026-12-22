import { getWhatsAppEnquiryUrl } from './routeEnquiry.mjs';
import { formatIndiaDate } from './ewayBill.mjs';
import { displayLoadPoints } from './loadPoints.mjs';
import { ewayBillsFromLoad } from './ewayBills.mjs';
import { loadPartiesFromRecord } from './loadParties.mjs';

const STATUS = { pending_loading: 'Pending Loading', loaded: 'Loaded', in_transit: 'In Transit', completed: 'Completed' };
const present = (item) => item !== undefined && item !== null && String(item).trim() !== '';

export function buildLoadWhatsAppShare(load) {
  const lines = [`LR: ${present(load.lrNumber) ? load.lrNumber : '—'}`, `Route: ${present(load.from) ? load.from : '—'} → ${present(load.to) ? load.to : '—'}`];
  if (present(load.memoNumber)) lines.splice(1, 0, `Memo No.: ${String(load.memoNumber).trim()}`);
  if (present(load.packageQuantity)) lines.push(`Packages: ${load.packageQuantity}`);
  if (present(load.weight)) lines.push(`Weight: ${load.weight} ${present(load.weightUnit) ? load.weightUnit : ''}`.trim());
  for (const [role, parties] of [['Consignor', loadPartiesFromRecord(load, 'consignor')], ['Consignee', loadPartiesFromRecord(load, 'consignee')]]) {
    if (parties.length > 1) lines.push(`${role}s:`);
    parties.forEach((party, index) => {
      const label = parties.length > 1 ? `${index + 1}. ` : `${role}: `;
      if (present(party.name)) lines.push(`${label}${String(party.name).trim()}`);
      if (present(party.contactNumber)) lines.push(`${parties.length > 1 ? '   Contact' : `${role} Contact`}: ${String(party.contactNumber).trim()}`);
    });
  }
  const loading = displayLoadPoints(load, 'loadingPoints', 'loadingPoint');
  const unloading = displayLoadPoints(load, 'unloadingPoints', 'unloadingPoint');
  if (loading) lines.push(`Loading: ${loading}`);
  if (unloading) lines.push(`Unloading: ${unloading}`);
  if (present(load.vehicleNumber)) lines.push(`Vehicle: ${load.vehicleNumber}`);
  if (present(load.driverMobile)) lines.push(`Driver Mobile: ${load.driverMobile}`);
  const broker = load.brokerSnapshot || {};
  if (present(broker.companyName || broker.name)) lines.push(`Broker: ${broker.companyName || broker.name}`);
  if (present(broker.mobile)) lines.push(`Broker Contact: ${String(broker.mobile).trim()}`);
  lines.push(`Status: ${STATUS[load.status] || (present(load.status) ? load.status : 'Unknown')}`);
  const ewayBills = ewayBillsFromLoad(load).filter((bill) => present(bill.number));
  if (ewayBills.length) {
    lines.push('E-Way Bills:');
    ewayBills.forEach((bill, index) => {
      const expiry = bill.expiryDate ? formatIndiaDate(bill.expiryDate, { day: '2-digit', month: '2-digit', year: 'numeric' }) : 'Date not set';
      lines.push(`${index + 1}. ${bill.number} - Exp: ${expiry}`);
    });
  }
  if (present(load.unloadedAt)) lines.push(`Delivery Date: ${formatIndiaDate(load.unloadedAt, { dateStyle: 'medium' })}`);
  const message = lines.join('\n');
  let url; let recipient = 'Choose a WhatsApp contact';
  if (present(broker.mobile)) {
    try {
      url = getWhatsAppEnquiryUrl(broker.mobile, message);
      recipient = broker.companyName || broker.name || broker.mobile;
    } catch { /* Invalid saved broker number falls back to WhatsApp contact selection. */ }
  }
  if (!url) url = `https://wa.me/?text=${encodeURIComponent(message)}`;
  return { message, url, recipient };
}
