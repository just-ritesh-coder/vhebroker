import React, { useState, useContext, useMemo } from 'react';
import {
  Plus, Eye, Pencil, Trash2, Users, Truck, MapPin, MessageCircle,
  ExternalLink, Weight, ChevronDown, ChevronUp, Power, AlertTriangle,
  Building2, Phone, FileText, Route, Filter, X, RotateCcw,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { PrimaryButton, SecondaryButton, DangerButton } from '../components/Buttons';
import { SearchInput, FilterDropdown } from '../components/SearchFilter';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import { FormInput, FormSelect, FormTextarea } from '../components/FormFields';
import { ToastContext } from '../layouts/AppLayout';
import {
  SAMPLE_BROKERS, SAMPLE_VEHICLES, INDIAN_STATES, INDIAN_CITIES, VEHICLE_TYPES,
} from '../data/sampleData';

const STATE_OPTIONS = INDIAN_STATES.map((s) => ({ value: s, label: s }));
const CITY_FORM_OPTIONS = INDIAN_CITIES.map((c) => ({ value: c, label: c }));
const VEHICLE_TYPE_FORM_OPTIONS = VEHICLE_TYPES.map((t) => ({ value: t, label: t }));

const EMPTY_FORM = {
  company_name: '', contact_person: '', mobile: '', alt_mobile: '',
  address: '', city: '', state: '', gst_number: '', notes: '', status: 'active',
};

const EMPTY_VEHICLE_FORM = {
  from_location: '', to_location: '', weight_capacity: '15',
  vehicle_type: 'Open Body', quantity: '1',
  available_date: new Date().toISOString().split('T')[0],
  notes: '', status: 'available',
};

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ── Fleet stats computed from vehicle records for a single broker ──
function computeFleetStats(brokerId, vehicles) {
  const bv = vehicles.filter((v) => v.broker_id === brokerId);
  if (bv.length === 0) return null;

  const types = new Set();
  let totalQty = 0;
  let availableQty = 0;
  let minWeight = Infinity;
  let maxWeight = 0;
  const routeSet = new Set();

  bv.forEach((v) => {
    types.add(v.vehicle_type);
    totalQty += v.quantity;
    if (v.status === 'available') availableQty += v.quantity;
    if (v.weight_capacity < minWeight) minWeight = v.weight_capacity;
    if (v.weight_capacity > maxWeight) maxWeight = v.weight_capacity;
    routeSet.add(`${v.from_location} → ${v.to_location}`);
  });

  return {
    types: [...types],
    totalQty,
    availableQty: Math.max(0, Math.min(availableQty, totalQty)),
    weightRange: minWeight === maxWeight ? `${minWeight}T` : `${minWeight}–${maxWeight}T`,
    routes: [...routeSet],
    recordCount: bv.length,
  };
}

export default function BrokerManagement() {
  const showToast = useContext(ToastContext);
  const [brokers, setBrokers] = useState(SAMPLE_BROKERS);
  const [vehicles] = useState(SAMPLE_VEHICLES);
  const [search, setSearch] = useState('');

  // ── Smart Filter States ──
  const [filterCity, setFilterCity] = useState('All');
  const [filterState, setFilterState] = useState('All');
  const [filterVehicleType, setFilterVehicleType] = useState('All');
  const [filterRoute, setFilterRoute] = useState('All');
  const [filterMinWeight, setFilterMinWeight] = useState('All');
  const [filterAvailability, setFilterAvailability] = useState('All');
  const [filterBrokerStatus, setFilterBrokerStatus] = useState('All');
  const [showFilters, setShowFilters] = useState(false);

  // Modals
  const [addModal, setAddModal]               = useState(false);
  const [editModal, setEditModal]             = useState(false);
  const [viewModal, setViewModal]             = useState(false);
  const [deleteModal, setDeleteModal]         = useState(false);
  const [addVehicleModal, setAddVehicleModal] = useState(false);
  const [selected, setSelected]               = useState(null);
  const [form, setForm]                       = useState(EMPTY_FORM);
  const [vehicleForm, setVehicleForm]         = useState(EMPTY_VEHICLE_FORM);
  const [errors, setErrors]                   = useState({});
  const [vehicleErrors, setVehicleErrors]     = useState({});

  // ── Aggregated stats ──
  const globalStats = useMemo(() => {
    const total = brokers.length;
    const active = brokers.filter((b) => b.status === 'active').length;
    const availVehicles = vehicles
      .filter((v) => v.status === 'available')
      .reduce((sum, v) => sum + v.quantity, 0);
    return { total, active, availVehicles };
  }, [brokers, vehicles]);

  // Fleet stats per broker (memoized map)
  const fleetMap = useMemo(() => {
    const map = {};
    brokers.forEach((b) => { map[b.id] = computeFleetStats(b.id, vehicles); });
    return map;
  }, [brokers, vehicles]);

  // Broker's vehicles for profile view modal
  const selectedBrokerVehicles = useMemo(() => {
    if (!selected) return [];
    return vehicles.filter((v) => v.broker_id === selected.id);
  }, [selected, vehicles]);

  // ── Dynamic Filter Options ──
  const cityOptions = useMemo(() => {
    const set = new Set();
    brokers.forEach((b) => { if (b.city) set.add(b.city); });
    return [{ value: 'All', label: 'All Cities' }, ...Array.from(set).sort().map((c) => ({ value: c, label: c }))];
  }, [brokers]);

  const stateFilterOptions = useMemo(() => {
    const set = new Set();
    brokers.forEach((b) => { if (b.state) set.add(b.state); });
    return [{ value: 'All', label: 'All States' }, ...Array.from(set).sort().map((s) => ({ value: s, label: s }))];
  }, [brokers]);

  const routeOptions = useMemo(() => {
    const set = new Set();
    vehicles.forEach((v) => {
      if (v.from_location && v.to_location) set.add(`${v.from_location} → ${v.to_location}`);
    });
    return [{ value: 'All', label: 'All Routes' }, ...Array.from(set).sort().map((r) => ({ value: r, label: r }))];
  }, [vehicles]);

  const vehicleTypeFilterOptions = useMemo(() => [
    { value: 'All', label: 'All Vehicle Types' },
    ...VEHICLE_TYPES.map((t) => ({ value: t, label: t })),
  ], []);

  const weightFilterOptions = [
    { value: 'All', label: 'Any Capacity' },
    { value: '5', label: '5+ Tons' },
    { value: '10', label: '10+ Tons' },
    { value: '15', label: '15+ Tons' },
    { value: '20', label: '20+ Tons' },
    { value: '25', label: '25+ Tons' },
  ];

  const availabilityFilterOptions = [
    { value: 'All', label: 'All Fleet Status' },
    { value: 'available', label: 'Has Available Vehicles' },
    { value: 'unavailable', label: 'No Available Vehicles' },
  ];

  const brokerStatusFilterOptions = [
    { value: 'All', label: 'All Broker Status' },
    { value: 'active', label: 'Active Brokers Only' },
    { value: 'inactive', label: 'Inactive Brokers Only' },
  ];

  // ── Smart Filter & Instant Search Logic ──
  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return brokers.filter((b) => {
      // 1. Smart Search (Broker Name, Company Name, Mobile Number, Alt Mobile, GSTIN)
      if (q) {
        const matchSearch =
          b.company_name.toLowerCase().includes(q) ||
          b.contact_person.toLowerCase().includes(q) ||
          b.mobile.includes(q) ||
          (b.alt_mobile && b.alt_mobile.includes(q)) ||
          (b.gst_number || '').toLowerCase().includes(q);
        if (!matchSearch) return false;
      }

      // 2. City Filter
      if (filterCity !== 'All' && (b.city || '').toLowerCase() !== filterCity.toLowerCase()) {
        return false;
      }

      // 3. State Filter
      if (filterState !== 'All' && (b.state || '').toLowerCase() !== filterState.toLowerCase()) {
        return false;
      }

      // 4. Broker Active/Inactive Status Filter
      if (filterBrokerStatus !== 'All' && b.status !== filterBrokerStatus) {
        return false;
      }

      // Linked vehicles for this broker
      const bv = vehicles.filter((v) => v.broker_id === b.id);

      // 5. Vehicle Type Filter
      if (filterVehicleType !== 'All') {
        const hasType = bv.some((v) => v.vehicle_type === filterVehicleType);
        if (!hasType) return false;
      }

      // 6. Supported Route Filter
      if (filterRoute !== 'All') {
        const hasRoute = bv.some((v) => `${v.from_location} → ${v.to_location}` === filterRoute);
        if (!hasRoute) return false;
      }

      // 7. Minimum Weight Capacity Filter
      if (filterMinWeight !== 'All') {
        const minW = Number(filterMinWeight);
        const hasCapacity = bv.some((v) => v.weight_capacity >= minW);
        if (!hasCapacity) return false;
      }

      // 8. Availability Status Filter
      if (filterAvailability === 'available') {
        const hasAvail = bv.some((v) => v.status === 'available' && v.quantity > 0);
        if (!hasAvail) return false;
      } else if (filterAvailability === 'unavailable') {
        const hasAvail = bv.some((v) => v.status === 'available' && v.quantity > 0);
        if (hasAvail) return false;
      }

      return true;
    });
  }, [
    brokers, vehicles, search, filterCity, filterState,
    filterVehicleType, filterRoute, filterMinWeight,
    filterAvailability, filterBrokerStatus,
  ]);

  // Active filter count
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (search.trim()) count++;
    if (filterCity !== 'All') count++;
    if (filterState !== 'All') count++;
    if (filterVehicleType !== 'All') count++;
    if (filterRoute !== 'All') count++;
    if (filterMinWeight !== 'All') count++;
    if (filterAvailability !== 'All') count++;
    if (filterBrokerStatus !== 'All') count++;
    return count;
  }, [
    search, filterCity, filterState, filterVehicleType,
    filterRoute, filterMinWeight, filterAvailability, filterBrokerStatus,
  ]);

  function clearAllFilters() {
    setSearch('');
    setFilterCity('All');
    setFilterState('All');
    setFilterVehicleType('All');
    setFilterRoute('All');
    setFilterMinWeight('All');
    setFilterAvailability('All');
    setFilterBrokerStatus('All');
  }

  // ── CRUD ──
  function validate(f) {
    const e = {};
    if (!f.company_name.trim()) e.company_name = 'Required';
    if (!f.contact_person.trim()) e.contact_person = 'Required';
    if (!f.mobile.trim()) e.mobile = 'Required';
    else if (!/^\d{10}$/.test(f.mobile)) e.mobile = 'Enter valid 10-digit mobile';
    return e;
  }
  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  function openAdd() { setForm(EMPTY_FORM); setErrors({}); setAddModal(true); }
  function handleAdd() {
    const e = validate(form);
    if (Object.keys(e).length) { setErrors(e); return; }
    setBrokers((prev) => [{ ...form, id: Date.now(), created_at: new Date().toISOString().split('T')[0] }, ...prev]);
    setAddModal(false);
    showToast('Broker added successfully!', 'success');
  }

  function openEdit(broker) { setSelected(broker); setForm({ ...broker }); setErrors({}); setEditModal(true); }
  function handleEdit() {
    const e = validate(form);
    if (Object.keys(e).length) { setErrors(e); return; }
    setBrokers((prev) => prev.map((b) => (b.id === selected.id ? { ...b, ...form } : b)));
    setEditModal(false);
    showToast('Broker updated successfully!', 'success');
  }

  function openView(broker) { setSelected(broker); setViewModal(true); }
  function openDelete(broker) { setSelected(broker); setDeleteModal(true); }
  const selectedDeleteVehicleCount = useMemo(() => {
    if (!selected) return 0;
    return vehicles.filter((v) => v.broker_id === selected.id).length;
  }, [selected, vehicles]);
  function handleDelete() {
    setBrokers((prev) => prev.filter((b) => b.id !== selected.id));
    setDeleteModal(false);
    showToast('Broker removed', 'info');
  }

  function toggleStatus(broker) {
    const next = broker.status === 'active' ? 'inactive' : 'active';
    setBrokers((prev) => prev.map((b) => (b.id === broker.id ? { ...b, status: next } : b)));
    showToast(`${broker.company_name} marked ${next}`, 'success');
  }

  function openWhatsApp(broker) {
    const phone = broker.mobile.replace(/\D/g, '');
    const cleanPhone = phone.startsWith('91') ? phone : `91${phone}`;
    const text = encodeURIComponent(
      `Hello ${broker.contact_person} ji (${broker.company_name}),\n\n` +
      `This is from Veer Hanuman Express Transport.\n` +
      `We would like to check your current vehicle availability.\n\n` +
      `Please share updated status.\n\nRegards,\nVeer Hanuman Express`
    );
    window.open(`https://wa.me/${cleanPhone}?text=${text}`, '_blank');
    showToast('Opening WhatsApp...', 'info');
  }

  // ── Vehicle Management for Broker ──
  function openAddVehicleForBroker(broker) {
    setSelected(broker);
    setVehicleForm({
      from_location: broker.city || '',
      to_location: '',
      weight_capacity: '15',
      vehicle_type: 'Open Body',
      quantity: '1',
      available_date: new Date().toISOString().split('T')[0],
      notes: '',
      status: 'available',
    });
    setVehicleErrors({});
    setAddVehicleModal(true);
  }

  function handleSaveVehicle() {
    const errs = {};
    if (!vehicleForm.from_location.trim()) errs.from_location = 'Required';
    if (!vehicleForm.to_location.trim()) errs.to_location = 'Required';
    if (!vehicleForm.weight_capacity) errs.weight_capacity = 'Required';
    if (Object.keys(errs).length) { setVehicleErrors(errs); return; }

    const newV = {
      id: Date.now(),
      broker_id: selected.id,
      company_name: selected.company_name,
      contact_person: selected.contact_person,
      broker_mobile: selected.mobile,
      from_location: vehicleForm.from_location.trim(),
      to_location: vehicleForm.to_location.trim(),
      weight_capacity: Number(vehicleForm.weight_capacity),
      vehicle_type: vehicleForm.vehicle_type,
      quantity: Math.max(1, Number(vehicleForm.quantity) || 1),
      available_date: vehicleForm.available_date,
      notes: vehicleForm.notes || '',
      status: vehicleForm.status,
    };

    setVehicles((prev) => [newV, ...prev]);
    setAddVehicleModal(false);
    showToast(`Vehicle record added for ${selected.company_name}!`, 'success');
  }

  function handleDeleteVehicle(vehicleId) {
    setVehicles((prev) => prev.filter((v) => v.id !== vehicleId));
    showToast('Vehicle entry removed', 'info');
  }

  return (
    <div>
      <PageHeader
        title="Broker Management"
        subtitle="Manage transport partners and their fleet capabilities"
        actions={
          <PrimaryButton onClick={openAdd} id="add-broker-btn">
            <Plus className="w-4 h-4" /> Add New Broker
          </PrimaryButton>
        }
      />

      {/* ── Overview Stats ── */}
      <div className="grid grid-cols-3 gap-4 mb-5">
        <StatCard title="Total Brokers" value={globalStats.total} subtitle="Registered partners" icon={<Users className="w-5 h-5" />} color="navy" />
        <StatCard title="Active Brokers" value={globalStats.active} subtitle="Currently active" icon={<Users className="w-5 h-5" />} color="green" />
        <StatCard title="Available Vehicles" value={globalStats.availVehicles} subtitle="Ready for loading" icon={<Truck className="w-5 h-5" />} color="blue" />
      </div>

      {/* ── Search & Filter Toolbar ── */}
      <div className="card p-4 mb-5 space-y-3">
        <div className="flex items-center gap-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search by broker name, company, mobile, GSTIN..."
            className="flex-1"
          />
          <button
            onClick={() => setShowFilters((v) => !v)}
            className={`flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
              showFilters || activeFilterCount > 0
                ? 'bg-navy-50 text-navy-700 border-navy-300'
                : 'text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Filter className="w-4 h-4" />
            Filters
            {activeFilterCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-navy-600 text-white text-[10px] flex items-center justify-center font-bold">
                {activeFilterCount}
              </span>
            )}
            {showFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {activeFilterCount > 0 && (
            <button
              onClick={clearAllFilters}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-500 hover:text-red-600 transition-colors"
              title="Clear all search and filters"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Clear All
            </button>
          )}
          <span className="text-sm font-medium text-slate-500 flex-shrink-0 ml-auto">
            Showing <strong className="text-slate-800">{filtered.length}</strong> of {brokers.length} brokers
          </span>
        </div>

        {/* ── Filter Dropdowns (Collapsible) ── */}
        {showFilters && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-4 gap-3">
            <div>
              <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">City</label>
              <FilterDropdown value={filterCity} onChange={setFilterCity} options={cityOptions} className="w-full" />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">State</label>
              <FilterDropdown value={filterState} onChange={setFilterState} options={stateFilterOptions} className="w-full" />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">Vehicle Type</label>
              <FilterDropdown value={filterVehicleType} onChange={setFilterVehicleType} options={vehicleTypeFilterOptions} className="w-full" />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">Supported Route</label>
              <FilterDropdown value={filterRoute} onChange={setFilterRoute} options={routeOptions} className="w-full" />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">Min. Capacity</label>
              <FilterDropdown value={filterMinWeight} onChange={setFilterMinWeight} options={weightFilterOptions} className="w-full" />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">Fleet Availability</label>
              <FilterDropdown value={filterAvailability} onChange={setFilterAvailability} options={availabilityFilterOptions} className="w-full" />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">Broker Status</label>
              <FilterDropdown value={filterBrokerStatus} onChange={setFilterBrokerStatus} options={brokerStatusFilterOptions} className="w-full" />
            </div>
            <div className="flex items-end">
              <button
                onClick={clearAllFilters}
                disabled={activeFilterCount === 0}
                className="w-full py-2 px-3 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Reset All Filters
              </button>
            </div>
          </div>
        )}

        {/* ── Active Filter Badges ── */}
        {activeFilterCount > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-semibold text-slate-400 mr-1">Active filters:</span>
            {search.trim() && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-navy-50 text-navy-700 border border-navy-200">
                Search: &ldquo;{search}&rdquo;
                <button onClick={() => setSearch('')}><X className="w-3 h-3 hover:text-navy-900" /></button>
              </span>
            )}
            {filterCity !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                City: {filterCity}
                <button onClick={() => setFilterCity('All')}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            {filterState !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                State: {filterState}
                <button onClick={() => setFilterState('All')}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            {filterVehicleType !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                Type: {filterVehicleType}
                <button onClick={() => setFilterVehicleType('All')}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            {filterRoute !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                Route: {filterRoute}
                <button onClick={() => setFilterRoute('All')}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            {filterMinWeight !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                Min: {filterMinWeight}T+
                <button onClick={() => setFilterMinWeight('All')}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            {filterAvailability !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                {filterAvailability === 'available' ? 'Has Available' : 'No Available'}
                <button onClick={() => setFilterAvailability('All')}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            {filterBrokerStatus !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                Status: {filterBrokerStatus === 'active' ? 'Active' : 'Inactive'}
                <button onClick={() => setFilterBrokerStatus('All')}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            <button onClick={clearAllFilters} className="text-[11px] text-navy-600 hover:underline font-semibold ml-1">
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* ── Broker Cards Grid ── */}
      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="No brokers match your criteria"
            description="No broker cards match the active search or filters. Try adjusting your search query or reset all filters."
            action={
              <SecondaryButton onClick={clearAllFilters} className="mt-2">
                <RotateCcw className="w-4 h-4" /> Reset All Filters
              </SecondaryButton>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-5">
          {filtered.map((b) => (
            <BrokerCard
              key={b.id}
              broker={b}
              fleet={fleetMap[b.id]}
              onView={() => openView(b)}
              onEdit={() => openEdit(b)}
              onAddVehicle={() => openAddVehicleForBroker(b)}
              onDelete={() => openDelete(b)}
              onToggleStatus={() => toggleStatus(b)}
              onWhatsApp={() => openWhatsApp(b)}
            />
          ))}
        </div>
      )}

      {/* ── Add Modal ── */}
      <Modal isOpen={addModal} onClose={() => setAddModal(false)} title="Add New Broker" size="lg">
        <BrokerForm form={form} setField={setField} errors={errors} stateOptions={STATE_OPTIONS} />
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setAddModal(false)}>Cancel</SecondaryButton>
          <PrimaryButton onClick={handleAdd}>Save Broker</PrimaryButton>
        </div>
      </Modal>

      {/* ── Edit Modal ── */}
      <Modal isOpen={editModal} onClose={() => setEditModal(false)} title="Edit Broker" size="lg">
        <BrokerForm form={form} setField={setField} errors={errors} stateOptions={STATE_OPTIONS} />
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setEditModal(false)}>Cancel</SecondaryButton>
          <PrimaryButton onClick={handleEdit}>Update Broker</PrimaryButton>
        </div>
      </Modal>

      {/* ── 360° Broker Profile Modal ── */}
      <Modal isOpen={viewModal} onClose={() => setViewModal(false)} title="Broker Profile — 360° View" size="xl">
        {selected && (
          <div className="p-6 space-y-6">
            {/* A. Company Overview */}
            <SectionHeading icon={<Building2 className="w-4 h-4" />} title="Company Overview" />
            <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-xl border border-slate-100">
              <div className={`w-14 h-14 rounded-xl flex items-center justify-center text-white font-bold text-xl flex-shrink-0 ${selected.status === 'active' ? 'bg-navy-600' : 'bg-slate-400'}`}>
                {selected.company_name.charAt(0)}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-slate-800 text-lg">{selected.company_name}</h3>
                <p className="text-sm text-slate-500">{selected.contact_person}</p>
              </div>
              <StatusBadge status={selected.status} />
            </div>
            <div className="grid grid-cols-3 gap-3 text-sm">
              <DetailGrid label="Broker Name" value={selected.contact_person} />
              <DetailGrid label="Company Name" value={selected.company_name} />
              <DetailGrid label="GSTIN" value={selected.gst_number || '—'} />
              <DetailGrid label="GST Registered Name" value={selected.company_name} />
              <DetailGrid label="Status" value={selected.status === 'active' ? 'Active' : 'Inactive'} />
              <DetailGrid label="Registered On" value={formatDate(selected.created_at)} />
            </div>

            {/* B. Contact Information */}
            <SectionHeading icon={<Phone className="w-4 h-4" />} title="Contact Information" />
            <div className="grid grid-cols-3 gap-3 text-sm">
              <DetailGrid label="Primary Mobile" value={selected.mobile} />
              <DetailGrid label="Alternate Mobile" value={selected.alt_mobile || '—'} />
              <DetailGrid label="City" value={selected.city || '—'} />
              <DetailGrid label="State" value={selected.state || '—'} />
              <div className="col-span-2"><DetailGrid label="Full Address" value={selected.address || '—'} /></div>
              <div className="col-span-3"><DetailGrid label="Notes" value={selected.notes || '—'} /></div>
            </div>

            {/* C. Fleet Capability Summary */}
            <SectionHeading icon={<Truck className="w-4 h-4" />} title="Fleet Capability Summary" />
            <FleetCapabilitySummary vehicles={selectedBrokerVehicles} />

            {/* D. Supported Routes */}
            <SectionHeading icon={<Route className="w-4 h-4" />} title="Supported Routes" />
            <SupportedRoutesSection vehicles={selectedBrokerVehicles} />

            {/* E. Vehicle Availability Records */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <SectionHeading icon={<FileText className="w-4 h-4" />} title={`Vehicle Availability Records (${selectedBrokerVehicles.length})`} />
              <button
                onClick={() => openAddVehicleForBroker(selected)}
                className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-navy-600 rounded-lg hover:bg-navy-700 transition-colors shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" /> Add Vehicle Record
              </button>
            </div>
            <VehicleRecordsTable
              vehicles={selectedBrokerVehicles}
              onDeleteVehicle={handleDeleteVehicle}
            />
          </div>
        )}
        <div className="flex justify-between items-center px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <div className="flex gap-2">
            <button onClick={() => { setViewModal(false); if (selected) openEdit(selected); }} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 rounded-lg hover:bg-navy-50 hover:text-navy-700 transition-colors border border-slate-200">
              <Pencil className="w-3.5 h-3.5" /> Edit Broker
            </button>
            {selected && (
              <button onClick={() => openAddVehicleForBroker(selected)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-navy-700 bg-navy-50 rounded-lg hover:bg-navy-100 transition-colors border border-navy-200">
                <Plus className="w-3.5 h-3.5" /> Add Vehicle
              </button>
            )}
            {selected && (
              <button onClick={() => openWhatsApp(selected)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors shadow-sm">
                <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
              </button>
            )}
          </div>
          <SecondaryButton onClick={() => setViewModal(false)}>Close</SecondaryButton>
        </div>
      </Modal>

      {/* ── Add Vehicle for Broker Modal ── */}
      <Modal isOpen={addVehicleModal} onClose={() => setAddVehicleModal(false)} title={`Add Vehicle Entry — ${selected?.company_name}`} size="lg">
        {selected && (
          <div className="p-6 grid grid-cols-2 gap-4">
            <div className="col-span-2 bg-navy-50 border border-navy-100 rounded-lg p-3">
              <p className="text-xs text-navy-600 font-medium">Adding vehicle for broker:</p>
              <p className="text-sm text-navy-900 font-bold">{selected.company_name} ({selected.contact_person}) • {selected.mobile}</p>
            </div>
            <FormSelect
              id="v_from"
              label="From Location (Origin)"
              required
              value={vehicleForm.from_location}
              onChange={(e) => setVehicleForm((f) => ({ ...f, from_location: e.target.value }))}
              options={CITY_FORM_OPTIONS}
              placeholder="— Select origin city —"
              error={vehicleErrors.from_location}
            />
            <FormSelect
              id="v_to"
              label="To Location (Destination)"
              required
              value={vehicleForm.to_location}
              onChange={(e) => setVehicleForm((f) => ({ ...f, to_location: e.target.value }))}
              options={CITY_FORM_OPTIONS}
              placeholder="— Select destination city —"
              error={vehicleErrors.to_location}
            />
            <FormInput
              id="v_weight"
              label="Weight Capacity (Tons)"
              required
              type="number"
              min="1"
              value={vehicleForm.weight_capacity}
              onChange={(e) => setVehicleForm((f) => ({ ...f, weight_capacity: e.target.value }))}
              placeholder="e.g. 15"
              error={vehicleErrors.weight_capacity}
            />
            <FormSelect
              id="v_type"
              label="Vehicle Type"
              required
              value={vehicleForm.vehicle_type}
              onChange={(e) => setVehicleForm((f) => ({ ...f, vehicle_type: e.target.value }))}
              options={VEHICLE_TYPE_FORM_OPTIONS}
            />
            <FormInput
              id="v_qty"
              label="Vehicle Quantity"
              required
              type="number"
              min="1"
              value={vehicleForm.quantity}
              onChange={(e) => setVehicleForm((f) => ({ ...f, quantity: e.target.value }))}
              placeholder="e.g. 1"
            />
            <FormInput
              id="v_date"
              label="Available Date"
              required
              type="date"
              value={vehicleForm.available_date}
              onChange={(e) => setVehicleForm((f) => ({ ...f, available_date: e.target.value }))}
            />
            <FormSelect
              id="v_status"
              label="Availability Status"
              value={vehicleForm.status}
              onChange={(e) => setVehicleForm((f) => ({ ...f, status: e.target.value }))}
              options={[{ value: 'available', label: 'Available' }, { value: 'booked', label: 'Booked' }]}
              className="col-span-2"
            />
            <FormTextarea
              id="v_notes"
              label="Route / Vehicle Notes"
              value={vehicleForm.notes}
              onChange={(e) => setVehicleForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="e.g. GPS enabled, 32ft MXL container, immediate loading"
              className="col-span-2"
              rows={2}
            />
          </div>
        )}
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setAddVehicleModal(false)}>Cancel</SecondaryButton>
          <PrimaryButton onClick={handleSaveVehicle}>Save Vehicle Record</PrimaryButton>
        </div>
      </Modal>

      {/* ── Delete Modal (safe deletion) ── */}
      <Modal isOpen={deleteModal} onClose={() => setDeleteModal(false)} title="Delete Broker" size="sm">
        <div className="p-6">
          <p className="text-sm text-slate-600">
            Are you sure you want to delete <strong>{selected?.company_name}</strong>? This action cannot be undone.
          </p>
          {selectedDeleteVehicleCount > 0 && (
            <div className="mt-3 flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
              <p className="text-xs text-amber-700">
                This broker has <strong>{selectedDeleteVehicleCount}</strong> linked vehicle record{selectedDeleteVehicleCount > 1 ? 's' : ''}. Deleting will orphan these records — they will remain in the system without a broker association.
              </p>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setDeleteModal(false)}>Cancel</SecondaryButton>
          <DangerButton onClick={handleDelete}>Delete{selectedDeleteVehicleCount > 0 ? ' Anyway' : ''}</DangerButton>
        </div>
      </Modal>
    </div>
  );
}

// ── Smart Broker Card ──
const MAX_ROUTES_SHOWN = 3;

function BrokerCard({ broker, fleet, onView, onEdit, onAddVehicle, onDelete, onToggleStatus, onWhatsApp }) {
  const [showAllRoutes, setShowAllRoutes] = useState(false);
  const b = broker;
  const hasFleet = !!fleet;

  return (
    <div className="card flex flex-col overflow-hidden hover:shadow-lg transition-shadow duration-200">
      {/* ─ Card Header: Identity ─ */}
      <div className="p-5 pb-3">
        <div className="flex items-start gap-3">
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 text-white font-bold text-base ${b.status === 'active' ? 'bg-navy-600' : 'bg-slate-400'}`}>
            {b.company_name.charAt(0)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-800 truncate">{b.company_name}</h3>
              <StatusBadge status={b.status} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">{b.contact_person}</p>
          </div>
        </div>

        {/* Contact & Location row */}
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
          <div className="flex items-center gap-1.5 text-slate-500 truncate" title={b.mobile}>
            <span className="font-mono text-slate-600">{b.mobile}</span>
          </div>
          <div className="flex items-center gap-1 text-slate-500 truncate">
            <MapPin className="w-3 h-3 flex-shrink-0 text-slate-400" />
            <span>{b.city ? `${b.city}, ${b.state || ''}` : '—'}</span>
          </div>
          {b.gst_number && (
            <div className="col-span-2 text-slate-400 truncate" title={b.gst_number}>
              GSTIN: <span className="font-mono text-slate-500">{b.gst_number}</span>
            </div>
          )}
        </div>
      </div>

      {/* ─ Fleet Capability Summary ─ */}
      <div className="mx-5 border-t border-slate-100 pt-3 pb-3">
        {hasFleet ? (
          <>
            {/* Vehicle types as pills */}
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {fleet.types.map((t) => (
                <span key={t} className="inline-flex items-center text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">
                  {t}
                </span>
              ))}
            </div>
            {/* Stat row */}
            <div className="grid grid-cols-3 gap-2">
              <FleetMiniStat icon={<Weight className="w-3 h-3" />} label="Capacity" value={fleet.weightRange} />
              <FleetMiniStat icon={<Truck className="w-3 h-3" />} label="Total Qty" value={fleet.totalQty} />
              <FleetMiniStat
                icon={<Truck className="w-3 h-3" />}
                label="Available"
                value={fleet.availableQty}
                highlight={fleet.availableQty > 0}
              />
            </div>
          </>
        ) : (
          <p className="text-xs text-slate-400 italic py-1">No fleet records linked</p>
        )}
      </div>

      {/* ─ Supported Routes ─ */}
      {hasFleet && fleet.routes.length > 0 && (
        <div className="mx-5 border-t border-slate-100 pt-2.5 pb-3">
          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Routes</p>
          <div className="space-y-1">
            {(showAllRoutes ? fleet.routes : fleet.routes.slice(0, MAX_ROUTES_SHOWN)).map((r) => (
              <div key={r} className="flex items-center gap-1.5 text-xs text-slate-600">
                <MapPin className="w-3 h-3 flex-shrink-0 text-navy-400" />
                <span className="truncate">{r}</span>
              </div>
            ))}
          </div>
          {fleet.routes.length > MAX_ROUTES_SHOWN && (
            <button
              onClick={() => setShowAllRoutes((v) => !v)}
              className="text-[11px] text-navy-600 font-medium mt-1.5 flex items-center gap-0.5 hover:underline"
            >
              {showAllRoutes ? (
                <><ChevronUp className="w-3 h-3" /> Show less</>
              ) : (
                <><ChevronDown className="w-3 h-3" /> +{fleet.routes.length - MAX_ROUTES_SHOWN} more</>
              )}
            </button>
          )}
        </div>
      )}

      {/* ─ Card Actions ─ */}
      <div className="mt-auto border-t border-slate-100 px-5 py-3 flex items-center gap-2 bg-slate-50/50 flex-wrap">
        <button
          onClick={onView}
          title="View Full Profile"
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 rounded-lg hover:bg-navy-50 hover:text-navy-700 transition-colors border border-slate-200"
        >
          <Eye className="w-3.5 h-3.5" /> View Profile
        </button>
        <button
          onClick={onEdit}
          title="Edit Broker"
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 rounded-lg hover:bg-navy-50 hover:text-navy-700 transition-colors border border-slate-200"
        >
          <Pencil className="w-3.5 h-3.5" /> Edit
        </button>
        <button
          onClick={onAddVehicle}
          title="Add Vehicle Entry"
          className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-navy-700 bg-navy-50 rounded-lg hover:bg-navy-100 transition-colors border border-navy-200"
        >
          <Plus className="w-3.5 h-3.5" /> Vehicle
        </button>
        <button
          onClick={onToggleStatus}
          title={b.status === 'active' ? 'Deactivate' : 'Activate'}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors border ${b.status === 'active' ? 'text-amber-600 border-amber-200 hover:bg-amber-50' : 'text-emerald-600 border-emerald-200 hover:bg-emerald-50'}`}
        >
          <Power className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onDelete}
          title="Delete Broker"
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-red-500 rounded-lg hover:bg-red-50 transition-colors border border-red-200"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onWhatsApp}
          title="Contact via WhatsApp"
          className="ml-auto flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors shadow-sm"
        >
          <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
        </button>
      </div>
    </div>
  );
}

// Mini stat inside fleet summary
function FleetMiniStat({ icon, label, value, highlight }) {
  return (
    <div className="bg-slate-50 rounded-lg px-2.5 py-1.5 text-center">
      <div className="flex items-center justify-center gap-1 text-slate-400 mb-0.5">{icon}<span className="text-[10px] font-medium">{label}</span></div>
      <p className={`text-sm font-bold ${highlight ? 'text-emerald-600' : 'text-slate-700'}`}>{value}</p>
    </div>
  );
}

// ── Broker Add/Edit Form ──
function BrokerForm({ form, setField, errors, stateOptions }) {
  return (
    <div className="p-6 grid grid-cols-2 gap-4">
      <FormInput id="company_name" label="Company / Transporter Name" required value={form.company_name} onChange={(e) => setField('company_name', e.target.value)} error={errors.company_name} placeholder="e.g. Shree Ram Roadways" className="col-span-2" />
      <FormInput id="contact_person" label="Contact Person" required value={form.contact_person} onChange={(e) => setField('contact_person', e.target.value)} error={errors.contact_person} placeholder="Full name" />
      <FormInput id="mobile" label="Mobile Number" required type="tel" maxLength={10} value={form.mobile} onChange={(e) => setField('mobile', e.target.value)} error={errors.mobile} placeholder="10-digit mobile number" />
      <FormInput id="alt_mobile" label="Alternate Mobile" type="tel" maxLength={10} value={form.alt_mobile || ''} onChange={(e) => setField('alt_mobile', e.target.value)} placeholder="Optional 10-digit mobile" />
      <FormInput id="gst_number" label="GSTIN" value={form.gst_number || ''} onChange={(e) => setField('gst_number', e.target.value)} placeholder="e.g. 07AABCS1429B1ZB" />
      <FormInput id="address" label="Office / Garage Address" value={form.address || ''} onChange={(e) => setField('address', e.target.value)} placeholder="Street / Area / Transport Nagar" className="col-span-2" />
      <FormInput id="city" label="City" value={form.city || ''} onChange={(e) => setField('city', e.target.value)} placeholder="e.g. Delhi" />
      <FormSelect id="state" label="State" value={form.state || ''} onChange={(e) => setField('state', e.target.value)} options={stateOptions} placeholder="Select state" />
      <FormSelect id="status" label="Status" value={form.status} onChange={(e) => setField('status', e.target.value)} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} className="col-span-2" />
      <FormTextarea id="notes" label="Notes" value={form.notes || ''} onChange={(e) => setField('notes', e.target.value)} placeholder="Specialized routes, vehicle types, fleet size, etc." className="col-span-2" rows={3} />
    </div>
  );
}

function DetailGrid({ label, value }) {
  return (
    <div className="flex gap-3">
      <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider w-28 flex-shrink-0 pt-0.5">{label}</span>
      <span className="text-sm text-slate-700 break-words">{value}</span>
    </div>
  );
}

// ── Profile Section Heading ──
function SectionHeading({ icon, title }) {
  return (
    <h4 className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-100 pb-2">
      <span className="text-navy-600">{icon}</span>{title}
    </h4>
  );
}

// ── C. Fleet Capability Summary (dynamic from vehicles) ──
function FleetCapabilitySummary({ vehicles }) {
  if (vehicles.length === 0) return <p className="text-xs text-slate-400 italic py-2">No fleet records linked to this broker.</p>;

  const typeCount = {};
  let totalQty = 0, availableQty = 0, minW = Infinity, maxW = 0;
  const routeSet = new Set();

  vehicles.forEach((v) => {
    typeCount[v.vehicle_type] = (typeCount[v.vehicle_type] || 0) + v.quantity;
    totalQty += v.quantity;
    if (v.status === 'available') availableQty += v.quantity;
    if (v.weight_capacity < minW) minW = v.weight_capacity;
    if (v.weight_capacity > maxW) maxW = v.weight_capacity;
    routeSet.add(`${v.from_location} → ${v.to_location}`);
  });
  availableQty = Math.max(0, Math.min(availableQty, totalQty));

  return (
    <div className="grid grid-cols-3 gap-3">
      <MiniMetric label="Total Listed Qty" value={totalQty} />
      <MiniMetric label="Available Qty" value={availableQty} highlight={availableQty > 0} />
      <MiniMetric label="Unique Routes" value={routeSet.size} />
      <MiniMetric label="Weight Range" value={minW === maxW ? `${minW}T` : `${minW}–${maxW}T`} />
      <div className="col-span-2 bg-slate-50 rounded-lg px-3 py-2">
        <p className="text-[10px] font-medium text-slate-400 uppercase mb-1">Vehicle Category Distribution</p>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(typeCount).map(([type, count]) => (
            <span key={type} className="inline-flex items-center text-[11px] font-medium text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
              {type} <span className="ml-1 font-bold text-navy-600">×{count}</span>
            </span>
          ))}
        </div>
      </div>
      <MiniMetric label="Availability" value={`${availableQty}/${totalQty}`} sub="Available / Total" />
    </div>
  );
}

function MiniMetric({ label, value, highlight, sub }) {
  return (
    <div className="bg-slate-50 rounded-lg px-3 py-2 text-center">
      <p className="text-[10px] font-medium text-slate-400 uppercase">{label}</p>
      <p className={`text-lg font-bold ${highlight ? 'text-emerald-600' : 'text-slate-700'}`}>{value}</p>
      {sub && <p className="text-[10px] text-slate-400">{sub}</p>}
    </div>
  );
}

// ── D. Supported Routes Section ──
function SupportedRoutesSection({ vehicles }) {
  if (vehicles.length === 0) return <p className="text-xs text-slate-400 italic py-2">No routes available.</p>;

  // group by route key
  const routeMap = {};
  vehicles.forEach((v) => {
    const key = `${v.from_location}→${v.to_location}`;
    if (!routeMap[key]) routeMap[key] = { from: v.from_location, to: v.to_location, types: new Set(), weights: [] };
    routeMap[key].types.add(v.vehicle_type);
    routeMap[key].weights.push(v.weight_capacity);
  });

  return (
    <div className="border border-slate-200 rounded-lg overflow-hidden">
      <table className="w-full text-xs">
        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
          <tr>
            <th className="py-2 px-3 text-left">Origin</th>
            <th className="py-2 px-3 text-left">Destination</th>
            <th className="py-2 px-3 text-left">Vehicle Types</th>
            <th className="py-2 px-3 text-left">Weight Capacity</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {Object.values(routeMap).map((r) => {
            const wMin = Math.min(...r.weights), wMax = Math.max(...r.weights);
            return (
              <tr key={`${r.from}→${r.to}`}>
                <td className="py-2 px-3 font-medium text-slate-700">{r.from}</td>
                <td className="py-2 px-3 font-medium text-slate-700">{r.to}</td>
                <td className="py-2 px-3 text-slate-600">{[...r.types].join(', ')}</td>
                <td className="py-2 px-3 text-slate-600">{wMin === wMax ? `${wMin}T` : `${wMin}–${wMax}T`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── E. Vehicle Availability Records Table ──
function VehicleRecordsTable({ vehicles, onDeleteVehicle }) {
  if (vehicles.length === 0) return <p className="text-xs text-slate-400 italic py-2">No vehicle records listed under this broker.</p>;

  return (
    <div className="border border-slate-200 rounded-lg overflow-hidden">
      <table className="w-full text-xs">
        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
          <tr>
            <th className="py-2 px-3 text-left">From</th>
            <th className="py-2 px-3 text-left">To</th>
            <th className="py-2 px-3 text-left">Vehicle Type</th>
            <th className="py-2 px-3 text-left">Weight</th>
            <th className="py-2 px-3 text-center">Total Qty</th>
            <th className="py-2 px-3 text-center">Remaining</th>
            <th className="py-2 px-3 text-left">Available Date</th>
            <th className="py-2 px-3 text-left">Status</th>
            {onDeleteVehicle && <th className="py-2 px-3 text-center">Action</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {vehicles.map((v) => (
            <tr key={v.id}>
              <td className="py-2 px-3 font-medium text-slate-700">{v.from_location}</td>
              <td className="py-2 px-3 font-medium text-slate-700">{v.to_location}</td>
              <td className="py-2 px-3 text-slate-600">{v.vehicle_type}</td>
              <td className="py-2 px-3 text-slate-600">{v.weight_capacity}T</td>
              <td className="py-2 px-3 text-center font-semibold text-slate-700">{v.quantity}</td>
              <td className="py-2 px-3 text-center font-semibold text-emerald-600">{Math.max(0, v.quantity)}</td>
              <td className="py-2 px-3 text-slate-500">{formatDate(v.available_date)}</td>
              <td className="py-2 px-3"><StatusBadge status={v.status} /></td>
              {onDeleteVehicle && (
                <td className="py-2 px-3 text-center">
                  <button
                    onClick={() => onDeleteVehicle(v.id)}
                    title="Remove vehicle entry"
                    className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
