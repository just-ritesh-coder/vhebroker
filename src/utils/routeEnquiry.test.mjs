import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRouteEnquirySearchParams, getWhatsAppEnquiryUrl, validateRouteEnquiry } from './routeEnquiry.mjs';

const enquiry = { from_city: 'Bhiwandi', to_city: 'Chennai', required_quantity: '', weight: '' };

test('accepts cities alone and optional enquiry fields without a remark', () => {
  assert.deepEqual(validateRouteEnquiry(enquiry), {});
  assert.deepEqual(validateRouteEnquiry({
    ...enquiry, required_quantity: '2', weight: '15', vehicle_type: 'Container', material_type: 'Textile',
  }), {});
});

test('rejects blank cities, nonpositive capacity and fractional or nonpositive quantity', () => {
  const errors = validateRouteEnquiry({ from_city: ' ', to_city: '', required_quantity: '1.5', weight: '0' });
  assert.deepEqual(Object.keys(errors), ['from_city', 'to_city', 'required_quantity', 'weight']);
  assert.ok(validateRouteEnquiry({ ...enquiry, required_quantity: '-1' }).required_quantity);
  assert.deepEqual(validateRouteEnquiry({ ...enquiry, weight: '0.5' }), {});
});

test('keeps quantity optional and validates an Other vehicle name and capacity unit', () => {
  assert.deepEqual(validateRouteEnquiry({ ...enquiry, required_quantity: '', vehicle_type: 'Container', weight: '', weight_unit: 'MT' }), {});
  assert.ok(validateRouteEnquiry({ ...enquiry, vehicle_type: 'Other', custom_vehicle_type: '' }).custom_vehicle_type);
  assert.deepEqual(validateRouteEnquiry({ ...enquiry, vehicle_type: 'Other', custom_vehicle_type: 'Refrigerated Truck', weight: '18', weight_unit: 'KG' }), {});
  assert.ok(validateRouteEnquiry({ ...enquiry, weight: '18', weight_unit: 'LB' }).weight_unit);
});

test('route search sends vehicle and capacity criteria but never truck quantity as availability', () => {
  const params = buildRouteEnquirySearchParams('Bhiwandi', 'Chennai', {
    vehicleType: 'Container', minCapacity: '18', capacityUnit: 'MT', requiredQuantity: '2',
  });
  assert.deepEqual([...params.entries()], [
    ['from', 'Bhiwandi'], ['to', 'Chennai'], ['vehicleType', 'Container'], ['minCapacity', '18'], ['capacityUnit', 'MT'],
  ]);
});

test('WhatsApp requires a remark and a valid saved mobile', () => {
  assert.throws(() => getWhatsAppEnquiryUrl('9876543210', ' \n '), /Enter a remark/);
  for (const number of ['', '1234567890', '+1 9876543210', '9876543210 ext 42']) {
    assert.throws(() => getWhatsAppEnquiryUrl(number, 'Enquiry'), /valid Indian mobile/);
  }
});

test('WhatsApp uses the selected number and preserves every character of the remark', () => {
  const remark = '  Bhiwandi se Chennai ke liye gaadi chahiye.\nAvailable ho toh contact karein. & धन्यवाद!  ';
  for (const mobile of ['9123456789', '+91 91234-56789', '0091 91234-56789', '09123456789']) {
    const url = new URL(getWhatsAppEnquiryUrl(mobile, remark));
    assert.equal(url.origin, 'https://wa.me');
    assert.equal(url.pathname, '/919123456789');
    assert.deepEqual([...url.searchParams], [['text', remark]]);
  }
});

test('keeps the supplied example, English and multiline Hindi remarks as the only message', () => {
  const remarks = [
    'Bhiwandi se Chennai ke liye gaadi chahiye. Available ho toh contact karein.',
    'Please call about the route. +91 (office) & dispatch? 100% #ready',
    'भिवंडी से चेन्नई के लिए गाड़ी चाहिए।\nकृपया संपर्क करें। 📦',
  ];
  for (const remark of remarks) {
    const link = getWhatsAppEnquiryUrl('9000000002', remark);
    assert.equal(link, `https://wa.me/919000000002?text=${encodeURIComponent(remark)}`);
    assert.deepEqual([...new URL(link).searchParams], [['text', remark]]);
  }
});
