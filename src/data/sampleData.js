// ── Sample Demo Data for Phase 2.6 UI ──────────────────────────────────
// Local realistic Indian demo data for Veer Hanuman Express TBMS.

export const SAMPLE_BROKERS = [
  {
    id: 1,
    company_name: 'Shree Ram Roadways',
    contact_person: 'Ramesh Sharma',
    mobile: '9876543210',
    alt_mobile: '9812345678',
    address: '12, Transport Nagar, Phase 1',
    city: 'Delhi',
    state: 'Delhi',
    gst_number: '07AABCS1429B1ZB',
    notes: 'Primary partner for North-West routes',
    status: 'active',
    created_at: '2024-01-15',
  },
  {
    id: 2,
    company_name: 'Bharat Logistics Pvt Ltd',
    contact_person: 'Suresh Patel',
    mobile: '9823456789',
    alt_mobile: '9800123456',
    address: 'Plot 45, GIDC Transport Hub',
    city: 'Ahmedabad',
    state: 'Gujarat',
    gst_number: '24AABCB1234C1ZA',
    notes: 'Specializes in container movement across Gujarat & Maharashtra',
    status: 'active',
    created_at: '2024-02-10',
  },
  {
    id: 3,
    company_name: 'Om Sai Freight Carriers',
    contact_person: 'Mahesh Yadav',
    mobile: '9712345678',
    alt_mobile: null,
    address: 'Near Transport Nagar, NH-8',
    city: 'Jaipur',
    state: 'Rajasthan',
    gst_number: '08AABCO9988D1Z9',
    notes: 'Western routes and open body fleet specialist',
    status: 'active',
    created_at: '2024-03-05',
  },
];

const today = new Date();
const d = (offset) => {
  const dt = new Date(today);
  dt.setDate(dt.getDate() + offset);
  return dt.toISOString().split('T')[0];
};

export const SAMPLE_VEHICLES = [
  {
    id: 1,
    broker_id: 1,
    company_name: 'Shree Ram Roadways',
    contact_person: 'Ramesh Sharma',
    broker_mobile: '9876543210',
    from_location: 'Delhi',
    to_location: 'Mumbai',
    weight_capacity: 25,
    vehicle_type: 'Container',
    quantity: 2,
    available_date: d(1),
    notes: 'GPS Enabled, 32ft MXL Container',
    status: 'available',
  },
  {
    id: 2,
    broker_id: 1,
    company_name: 'Shree Ram Roadways',
    contact_person: 'Ramesh Sharma',
    broker_mobile: '9876543210',
    from_location: 'Delhi',
    to_location: 'Jaipur',
    weight_capacity: 10,
    vehicle_type: 'Open Body',
    quantity: 3,
    available_date: d(0),
    notes: 'Regular daily run, 19ft Open Body',
    status: 'available',
  },
  {
    id: 3,
    broker_id: 2,
    company_name: 'Bharat Logistics Pvt Ltd',
    contact_person: 'Suresh Patel',
    broker_mobile: '9823456789',
    from_location: 'Ahmedabad',
    to_location: 'Mumbai',
    weight_capacity: 20,
    vehicle_type: 'Container',
    quantity: 2,
    available_date: d(1),
    notes: 'Express transit, 24ft container',
    status: 'available',
  },
  {
    id: 4,
    broker_id: 2,
    company_name: 'Bharat Logistics Pvt Ltd',
    contact_person: 'Suresh Patel',
    broker_mobile: '9823456789',
    from_location: 'Ahmedabad',
    to_location: 'Delhi',
    weight_capacity: 15,
    vehicle_type: 'Open Body',
    quantity: 1,
    available_date: d(2),
    notes: 'Tarp covered open body truck',
    status: 'available',
  },
  {
    id: 5,
    broker_id: 3,
    company_name: 'Om Sai Freight Carriers',
    contact_person: 'Mahesh Yadav',
    broker_mobile: '9712345678',
    from_location: 'Jaipur',
    to_location: 'Delhi',
    weight_capacity: 10,
    vehicle_type: 'Open Body',
    quantity: 2,
    available_date: d(0),
    notes: 'Immediate loading available near NH-8',
    status: 'available',
  },
  {
    id: 6,
    broker_id: 3,
    company_name: 'Om Sai Freight Carriers',
    contact_person: 'Mahesh Yadav',
    broker_mobile: '9712345678',
    from_location: 'Jaipur',
    to_location: 'Ahmedabad',
    weight_capacity: 22,
    vehicle_type: 'Trailer',
    quantity: 1,
    available_date: d(3),
    notes: '40ft High Bed Trailer',
    status: 'available',
  },
];

export const VEHICLE_TYPES = ['Open Body', 'Container', 'Trailer', 'Other'];

export const INDIAN_CITIES = [
  'Delhi', 'Mumbai', 'Ahmedabad', 'Jaipur', 'Ludhiana', 'Agra', 'Nagpur',
  'Indore', 'Hyderabad', 'Kolkata', 'Chennai', 'Bangalore', 'Pune', 'Surat',
  'Chandigarh', 'Patna', 'Bhopal', 'Vadodara', 'Rajkot', 'Coimbatore',
  'Lucknow', 'Kanpur', 'Visakhapatnam', 'Kochi', 'Amritsar',
];

export const INDIAN_STATES = [
  'Andhra Pradesh', 'Delhi', 'Gujarat', 'Haryana', 'Karnataka', 'Kerala',
  'Madhya Pradesh', 'Maharashtra', 'Punjab', 'Rajasthan', 'Tamil Nadu',
  'Telangana', 'Uttar Pradesh', 'West Bengal', 'Bihar', 'Odisha',
];
