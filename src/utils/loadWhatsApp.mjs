import { getWhatsAppEnquiryUrl } from './routeEnquiry.mjs';
import { formatIndiaDate } from './ewayBill.mjs';

const STATUS = { pending_loading: 'Pending Loading', loaded: 'Loaded', in_transit: 'In Transit', completed: 'Completed' };
const present = (item) => item !== undefined && item !== null && String(item).trim() !== '';

export function buildLoadWhatsAppShare(load) {
  const lines = [`LR: ${present(load.lrNumber) ? load.lrNumber : '—'}`, `Route: ${present(load.from) ? load.from : '—'} → ${present(load.to) ? load.to : '—'}`];
  if (present(load.memoNumber)) lines.splice(1, 0, `Memo No.: ${String(load.memoNumber).trim()}`);
  if (present(load.packageQuantity)) lines.push(`Packages: ${load.packageQuantity}`);
  if (present(load.weight)) lines.push(`Weight: ${load.weight} ${present(load.weightUnit) ? load.weightUnit : ''}`.trim());
  if (present(load.consignor?.name)) lines.push(`Consignor: ${String(load.consignor.name).trim()}`);
  if (present(load.consignor?.contactNumber)) lines.push(`Consignor Contact: ${String(load.consignor.contactNumber).trim()}`);
  if (present(load.consignee?.name)) lines.push(`Consignee: ${String(load.consignee.name).trim()}`);
  if (present(load.consignee?.contactNumber)) lines.push(`Consignee Contact: ${String(load.consignee.contactNumber).trim()}`);
  if (present(load.vehicleNumber)) lines.push(`Vehicle: ${load.vehicleNumber}`);
  if (present(load.driverMobile)) lines.push(`Driver Mobile: ${load.driverMobile}`);
  const broker = load.brokerSnapshot || {};
  if (present(broker.companyName || broker.name)) lines.push(`Broker: ${broker.companyName || broker.name}`);
  if (present(broker.mobile)) lines.push(`Broker Contact: ${String(broker.mobile).trim()}`);
  lines.push(`Status: ${STATUS[load.status] || (present(load.status) ? load.status : 'Unknown')}`);
  if (present(load.ewayBillNumber)) {
    lines.push(`E-Way Bill: ${load.ewayBillNumber}`);
    if (present(load.ewayBillExpiresAt)) lines.push(`Valid Till: ${formatIndiaDate(load.ewayBillExpiresAt)}`);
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
