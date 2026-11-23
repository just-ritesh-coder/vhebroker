import React, { useState, useContext, useMemo, useEffect, useRef } from 'react';
import {
  Plus, Pencil, Trash2, Truck, Eye, RotateCcw, AlertTriangle,
  Loader2, Power, MinusCircle, PlusCircle, Building2,
  Calendar, Weight, ChevronLeft, ChevronRight, X,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import { PrimaryButton, SecondaryButton, DangerButton } from '../components/Buttons';
import { SearchInput, FilterDropdown } from '../components/SearchFilter';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import { FormInput, FormSelect, FormTextarea } from '../components/FormFields';
import { ToastContext } from '../layouts/AppLayout';
import { vehicleService } from '../services/vehicleService';
import { brokerService } from '../services/brokerService';
import { VEHICLE_TYPES } from '../data/sampleData';
import { dateInputValue, localDateInputValue } from '../utils/dateInput.mjs';

const TYPE_FILTER_OPTIONS = [
  { value: 'All', label: 'All Types' },
  ...VEHICLE_TYPES.map((t) => ({ value: t, label: t })),
];

const STATUS_FILTER_OPTIONS = [
  { value: 'All', label: 'All Statuses' },
  { value: 'Available', label: 'Available' },
  { value: 'Partially Available', label: 'Partially Available' },
  { value: 'Unavailable', label: 'Unavailable' },
];

const CAPACITY_FILTER_OPTIONS = [
  { value: 'All', label: 'All Capacities' },
  { value: '1-10', label: '1 – 10 Tons' },
  { value: '10-20', label: '10 – 20 Tons' },
  { value: '20-30', label: '20 – 30 Tons' },
  { value: '30+', label: '30+ Tons' },
];

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest First' },
  { value: 'capacity_desc', label: 'Capacity (High → Low)' },
  { value: 'capacity_asc', label: 'Capacity (Low → High)' },
  { value: 'oldest', label: 'Oldest First' },
];

const TYPE_OPTIONS = VEHICLE_TYPES.map((t) => ({ value: t, label: t }));

const EMPTY_FORM = {
  broker_id: '',
  vehicle_type: 'Open Body',
  weight_capacity: '15',
  quantity: '1',
  available_quantity: '1',
  available_date: localDateInputValue(),
  notes: '',
  isActive: true,
  servesAllRoutes: true,
  routes: [],
};

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function normalizeDateToIso(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return dateStr || null;
  const trimmed = dateStr.trim();
  const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return trimmed;
}

function formatApiErrorMessage(err, fallback = 'Validation failed') {
  const details = err.data?.error?.details;
  if (details && typeof details === 'object' && Object.keys(details).length > 0) {
    return Object.entries(details)
      .map(([k, v]) => {
        const fieldName = k
          .replace(/([A-Z])/g, ' $1')
          .replace(/_/g, ' ')
          .replace(/^./, (s) => s.toUpperCase())
          .trim();
        return `${fieldName}: ${v}`;
      })
      .join('; ');
  }
  return err.data?.error?.message || err.message || fallback;
}

export default function VehicleAvailability() {
  const showToast = useContext(ToastContext);

  // ── Vehicle List & Pagination State ──
  const [vehicles, setVehicles] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const vehicleRequestId = useRef(0);

  // ── Filters & Search (Debounced 300ms) ──
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [brokerFilter, setBrokerFilter] = useState('All');
  const [capacityFilter, setCapacityFilter] = useState('All');
  const [sortOption, setSortOption] = useState('newest');

  // ── Active Brokers List for Selection & Filter ──
  const [activeBrokers, setActiveBrokers] = useState([]);
  const [brokersLoading, setBrokersLoading] = useState(false);

  // ── Modals & Action States ──
  const [addModal, setAddModal] = useState(false);
  const [editModal, setEditModal] = useState(false);
  const [viewModal, setViewModal] = useState(false);
  const [deleteModal, setDeleteModal] = useState(false);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [actionLoading, setActionLoading] = useState({});

  // ── Debounce Search (300ms) ──
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // ── Fetch Active Brokers for Dropdowns ──
  useEffect(() => {
    async function loadBrokers() {
      setBrokersLoading(true);
      try {
        const allBrokers = [];
        let page = 1;
        let pages = 1;
        while (page <= pages) {
          const data = await brokerService.list({ page, limit: 50, status: 'active', archived: 'false' });
          allBrokers.push(...(data?.brokers || []));
          pages = Math.max(1, data?.pages || 1);
          page += 1;
        }
        setActiveBrokers(allBrokers);
      } catch (_) {
        // Handled silently
      } finally {
        setBrokersLoading(false);
      }
    }
    loadBrokers();
  }, []);

  // Broker filter dropdown options
  const brokerFilterOptions = useMemo(() => [
    { value: 'All', label: 'All Transporters' },
    ...activeBrokers.map((b) => ({ value: b.id || b._id, label: b.company_name || b.companyName })),
  ], [activeBrokers]);

  // Broker form selection options
  const brokerFormOptions = useMemo(() => [
    ...activeBrokers.map((b) => ({
      value: b.id || b._id,
      label: `${b.company_name || b.companyName} (${b.contact_person || b.contactPerson || b.name || ''})`,
      broker: b,
    })),
  ], [activeBrokers]);

  // Selected broker object in form
  const selectedBroker = useMemo(() => {
    if (!form.broker_id) return null;
    return activeBrokers.find((b) => (b.id || b._id) === form.broker_id) || null;
  }, [form.broker_id, activeBrokers]);

  // ── Fetch Vehicles from Server ──
  const fetchVehicles = async () => {
    const requestId = ++vehicleRequestId.current;
    setLoading(true);
    setError(null);
    try {
      let minCapacity;
      let maxCapacity;
      if (capacityFilter === '1-10') { minCapacity = 1; maxCapacity = 10; }
      else if (capacityFilter === '10-20') { minCapacity = 10; maxCapacity = 20; }
      else if (capacityFilter === '20-30') { minCapacity = 20; maxCapacity = 30; }
      else if (capacityFilter === '30+') { minCapacity = 30; }

      const data = await vehicleService.list({
        page,
        limit: 12,
        q: debouncedSearch.trim() || undefined,
        vehicleType: typeFilter !== 'All' ? typeFilter : undefined,
        availabilityStatus: statusFilter !== 'All' ? statusFilter : undefined,
        broker: brokerFilter !== 'All' ? brokerFilter : undefined,
        minCapacity,
        maxCapacity,
        sort: sortOption,
      });

      if (requestId === vehicleRequestId.current) {
        setVehicles(data?.vehicles || []);
        setTotalCount(data?.total || 0);
        setTotalPages(data?.pages || 1);
      }
    } catch (err) {
      if (requestId === vehicleRequestId.current) {
        setError(err.message || 'Failed to connect to backend server');
      }
    } finally {
      if (requestId === vehicleRequestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchVehicles();
  }, [
    page,
    debouncedSearch,
    typeFilter,
    statusFilter,
    brokerFilter,
    capacityFilter,
    sortOption,
  ]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (search.trim()) count++;
    if (typeFilter !== 'All') count++;
    if (statusFilter !== 'All') count++;
    if (brokerFilter !== 'All') count++;
    if (capacityFilter !== 'All') count++;
    if (sortOption !== 'newest') count++;
    return count;
  }, [search, typeFilter, statusFilter, brokerFilter, capacityFilter, sortOption]);

  function clearAllFilters() {
    setSearch('');
    setDebouncedSearch('');
    setTypeFilter('All');
    setStatusFilter('All');
    setBrokerFilter('All');
    setCapacityFilter('All');
    setSortOption('newest');
    setPage(1);
  }

  // ── Form Validation ──
  function validate(f, isEdit = false) {
    const e = {};
    if (!isEdit && !f.broker_id) e.broker_id = 'Please select a transporter / broker';
    if (!f.vehicle_type?.trim()) e.vehicle_type = 'Vehicle type is required';

    const capNum = Number(f.weight_capacity);
    if (!f.weight_capacity || isNaN(capNum) || capNum <= 0) {
      e.weight_capacity = 'Enter a valid capacity in tons (> 0)';
    }

    const totalNum = Number(f.quantity);
    if (f.quantity === '' || isNaN(totalNum) || !Number.isInteger(totalNum) || totalNum < 0) {
      e.quantity = 'Total quantity must be an integer >= 0';
    }

    const availNum = Number(f.available_quantity);
    if (f.available_quantity === '' || isNaN(availNum) || !Number.isInteger(availNum) || availNum < 0) {
      e.available_quantity = 'Available quantity must be an integer >= 0';
    } else if (!e.quantity && availNum > totalNum) {
      e.available_quantity = 'Available quantity cannot exceed total quantity';
    }

    if (f.servesAllRoutes === false) {
      if (!f.routes || f.routes.length === 0) {
        e.routes = 'Please select at least one route this vehicle serves';
      }
    }

    return e;
  }

  const setField = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));

  // ── Open Modals ──
  function openAdd() {
    setForm(EMPTY_FORM);
    setErrors({});
    setAddModal(true);
  }

  function openEdit(v) {
    setSelected(v);
    setForm({
      broker_id: String(v.broker_id || v.broker?._id || v.broker || ''),
      vehicle_type: v.vehicle_type || v.vehicleType || 'Open Body',
      weight_capacity: String(v.weight_capacity || v.capacityTons || ''),
      quantity: String(v.quantity ?? v.totalQuantity ?? 1),
      available_quantity: String(v.available_quantity ?? v.availableQuantity ?? 1),
      available_date: dateInputValue(v.available_date || v.availableDate),
      notes: v.notes || '',
      isActive: v.isActive !== undefined ? v.isActive : true,
      servesAllRoutes: v.servesAllRoutes !== false && v.serves_all_routes !== false,
      routes: Array.isArray(v.routes) ? v.routes : [],
    });
    setErrors({});
    setEditModal(true);
  }

  function openView(v) {
    setSelected(v);
    setViewModal(true);
  }

  function openDelete(v) {
    setSelected(v);
    setDeleteModal(true);
  }

  // ── Add & Edit Handlers ──
  async function handleAdd() {
    const e = validate(form, false);
    if (Object.keys(e).length) { setErrors(e); return; }

    setSubmitting(true);
    try {
      await vehicleService.create({
        broker: form.broker_id,
        vehicleType: form.vehicle_type,
        capacityTons: Number(form.weight_capacity),
        totalQuantity: Number(form.quantity),
        availableQuantity: Number(form.available_quantity),
        availableDate: normalizeDateToIso(form.available_date),
        notes: form.notes?.trim() || '',
        isActive: form.isActive,
        servesAllRoutes: form.servesAllRoutes !== false,
        routes: form.servesAllRoutes === false ? form.routes : [],
      });
      setAddModal(false);
      showToast('Vehicle entry added successfully!', 'success');
      fetchVehicles();
    } catch (err) {
      if (err.data?.error?.details && typeof err.data.error.details === 'object') {
        setErrors(err.data.error.details);
      }
      showToast(formatApiErrorMessage(err, 'Failed to add vehicle entry'), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEdit() {
    const e = validate(form, true);
    if (Object.keys(e).length) { setErrors(e); return; }

    setSubmitting(true);
    try {
      const updated = await vehicleService.update(selected.id || selected._id, {
        vehicleType: form.vehicle_type,
        capacityTons: Number(form.weight_capacity),
        totalQuantity: Number(form.quantity),
        availableQuantity: Number(form.available_quantity),
        availableDate: normalizeDateToIso(form.available_date),
        notes: form.notes?.trim() || '',
        isActive: form.isActive,
        servesAllRoutes: form.servesAllRoutes !== false,
        routes: form.servesAllRoutes === false ? form.routes : [],
      });

      // Update row in state
      if (updated) {
        setVehicles((prev) => prev.map((item) => ((item.id || item._id) === (selected.id || selected._id) ? updated : item)));
      }
      setEditModal(false);
      showToast('Vehicle entry updated successfully!', 'success');
      fetchVehicles();
    } catch (err) {
      if (err.data?.error?.details && typeof err.data.error.details === 'object') {
        setErrors(err.data.error.details);
      }
      showToast(formatApiErrorMessage(err, 'Failed to update vehicle'), 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!selected) return;
    setSubmitting(true);
    try {
      await vehicleService.remove(selected.id || selected._id);
      setDeleteModal(false);
      showToast('Vehicle record deleted permanently', 'info');
      fetchVehicles();
    } catch (err) {
      showToast(err.message || 'Failed to delete vehicle', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  // ── Quick Actions ──
  const setVehicleActionState = (vId, isLoading) => {
    setActionLoading((prev) => ({ ...prev, [vId]: isLoading }));
  };

  async function handleBook(v) {
    const vId = v.id || v._id;
    const avail = v.available_quantity ?? v.availableQuantity ?? 0;
    if (avail <= 0) {
      showToast('Cannot book vehicle: 0 units currently available', 'error');
      return;
    }

    setVehicleActionState(vId, true);
    try {
      const updated = await vehicleService.book(vId, 1);
      setVehicles((prev) => prev.map((item) => ((item.id || item._id) === vId ? updated : item)));
      showToast(`1 ${v.vehicle_type || v.vehicleType} booked successfully!`, 'success');
    } catch (err) {
      showToast(err.message || 'Booking failed: no available vehicles remaining', 'error');
    } finally {
      setVehicleActionState(vId, false);
    }
  }

  async function handleRelease(v) {
    const vId = v.id || v._id;
    const avail = v.available_quantity ?? v.availableQuantity ?? 0;
    const total = v.quantity ?? v.totalQuantity ?? 0;
    if (avail >= total) {
      showToast('Cannot release vehicle: all units are already marked available', 'error');
      return;
    }

    setVehicleActionState(vId, true);
    try {
      const updated = await vehicleService.release(vId, 1);
      setVehicles((prev) => prev.map((item) => ((item.id || item._id) === vId ? updated : item)));
      showToast(`1 ${v.vehicle_type || v.vehicleType} released to available!`, 'success');
    } catch (err) {
      showToast(err.message || 'Release failed: vehicle already at total capacity', 'error');
    } finally {
      setVehicleActionState(vId, false);
    }
  }

  async function handleToggleActive(v) {
    const vId = v.id || v._id;
    const currentActive = v.isActive !== undefined ? v.isActive : true;
    setVehicleActionState(vId, true);
    try {
      const updated = await vehicleService.setActive(vId, !currentActive);
      setVehicles((prev) => prev.map((item) => ((item.id || item._id) === vId ? updated : item)));
      showToast(
        !currentActive ? 'Vehicle marked as Available' : 'Vehicle marked as Inactive / Unavailable',
        'info'
      );
    } catch (err) {
      showToast(err.message || 'Failed to update vehicle active status', 'error');
    } finally {
      setVehicleActionState(vId, false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Vehicle Availability"
        subtitle="Manage daily fleet availability, bookings, capacity and real-time status"
        actions={
          <PrimaryButton onClick={openAdd} id="add-vehicle-btn">
            <Plus className="w-4 h-4" /> Add Vehicle Entry
          </PrimaryButton>
        }
      />

      {/* Online-Only Error Banner with Retry */}
      {error && (
        <div className="mb-5 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between text-xs text-red-700 shadow-sm">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <span className="font-medium">Unable to load vehicles: {error}</span>
          </div>
          <button
            onClick={fetchVehicles}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-800 rounded-lg font-semibold transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="card p-4 mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search broker, vehicle type, notes..."
          className="flex-1 min-w-[220px]"
        />
        <FilterDropdown
          value={typeFilter}
          onChange={(v) => { setTypeFilter(v); setPage(1); }}
          options={TYPE_FILTER_OPTIONS}
          className="w-40"
        />
        <FilterDropdown
          value={statusFilter}
          onChange={(v) => { setStatusFilter(v); setPage(1); }}
          options={STATUS_FILTER_OPTIONS}
          className="w-44"
        />
        <FilterDropdown
          value={brokerFilter}
          onChange={(v) => { setBrokerFilter(v); setPage(1); }}
          options={brokerFilterOptions}
          className="w-48"
        />
        <FilterDropdown
          value={capacityFilter}
          onChange={(v) => { setCapacityFilter(v); setPage(1); }}
          options={CAPACITY_FILTER_OPTIONS}
          className="w-36"
        />
        <FilterDropdown
          value={sortOption}
          onChange={(v) => { setSortOption(v); setPage(1); }}
          options={SORT_OPTIONS}
          className="w-44"
        />

        {activeFilterCount > 0 && (
          <button
            onClick={clearAllFilters}
            className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-3.5 h-3.5" /> Reset
          </button>
        )}

        <span className="text-xs font-medium text-slate-400 ml-auto">
          {totalCount} vehicle record{totalCount === 1 ? '' : 's'}
        </span>
      </div>

      {/* Vehicles Table Card */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                {['Transporter / Broker', 'Routes Served', 'Type', 'Capacity', 'Availability', 'Status', 'Date', 'Quick Actions'].map((h) => (
                  <th key={h} className="table-header">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                // ── Loading Skeleton ──
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="table-cell">
                      <div className="h-4 bg-slate-200 rounded w-36 mb-1.5"></div>
                      <div className="h-3 bg-slate-100 rounded w-24"></div>
                    </td>
                    <td className="table-cell"><div className="h-4 bg-slate-200 rounded w-24"></div></td>
                    <td className="table-cell"><div className="h-5 bg-slate-200 rounded-full w-20"></div></td>
                    <td className="table-cell"><div className="h-4 bg-slate-200 rounded w-12"></div></td>
                    <td className="table-cell"><div className="h-4 bg-slate-200 rounded w-28"></div></td>
                    <td className="table-cell"><div className="h-5 bg-slate-200 rounded-full w-24"></div></td>
                    <td className="table-cell"><div className="h-4 bg-slate-200 rounded w-20"></div></td>
                    <td className="table-cell"><div className="h-7 bg-slate-100 rounded w-32"></div></td>
                  </tr>
                ))
              ) : vehicles.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    {activeFilterCount > 0 ? (
                      <EmptyState
                        icon={<Truck className="w-6 h-6 text-slate-400" />}
                        title="No vehicle entries found"
                        description="Try adjusting your filters or search query."
                        action={<SecondaryButton onClick={clearAllFilters}>Reset Filters</SecondaryButton>}
                      />
                    ) : (
                      <EmptyState
                        icon={<Truck className="w-6 h-6 text-slate-400" />}
                        title="No vehicles yet"
                        description="Add your first vehicle record to begin tracking fleet availability."
                        action={<PrimaryButton onClick={openAdd}><Plus className="w-4 h-4" /> Add Vehicle</PrimaryButton>}
                      />
                    )}
                  </td>
                </tr>
              ) : (
                vehicles.map((v) => {
                  const vId = v.id || v._id;
                  const isBusy = !!actionLoading[vId] || submitting;
                  const total = v.quantity ?? v.totalQuantity ?? 0;
                  const avail = v.available_quantity ?? v.availableQuantity ?? 0;
                  const statusLabel = v.availabilityStatus || v.status;
                  const brokerName = v.company_name || v.brokerSummary?.companyName || '—';
                  const contact = v.contact_person || v.brokerSummary?.name || '';
                  const mobile = v.broker_mobile || v.brokerSummary?.mobile || '';
                  const isActive = v.isActive !== undefined ? v.isActive : true;

                  return (
                    <tr key={vId} className="hover:bg-slate-50 transition-colors">
                      {/* Transporter / Broker Column */}
                      <td className="table-cell">
                        <p className="font-semibold text-slate-800 max-w-[180px] truncate">{brokerName}</p>
                        <p className="text-xs text-slate-500 font-medium truncate">
                          {contact ? `${contact} • ` : ''}
                          <span className="font-mono text-slate-600">{mobile}</span>
                        </p>
                      </td>

                      {/* Routes Served */}
                      <td className="table-cell text-xs">
                        {v.servesAllRoutes !== false && v.serves_all_routes !== false ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                            All routes
                          </span>
                        ) : v.routes && v.routes.length > 0 ? (
                          <div className="flex items-center gap-1 font-medium text-slate-700 truncate max-w-[170px]" title={v.routes.map(r => `${r.from} → ${r.to}`).join(', ')}>
                            <span>{v.routes[0].from} → {v.routes[0].to}</span>
                            {v.routes.length > 1 && (
                              <span className="inline-block text-[10px] text-navy-600 bg-navy-50 border border-navy-200 px-1.5 py-0.2 rounded font-semibold whitespace-nowrap">
                                +{v.routes.length - 1}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-amber-600 italic text-[11px]">Unassigned</span>
                        )}
                      </td>

                      {/* Vehicle Type */}
                      <td className="table-cell">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-full">
                          {v.vehicle_type || v.vehicleType}
                        </span>
                      </td>

                      {/* Capacity */}
                      <td className="table-cell">
                        <span className="font-bold text-slate-800 text-sm">{v.weight_capacity || v.capacityTons}</span>
                        <span className="text-slate-400 text-xs ml-0.5">T</span>
                      </td>

                      {/* Availability (x of y available) */}
                      <td className="table-cell">
                        <div className="flex flex-col gap-1">
                          <span className="text-xs font-medium text-slate-700">
                            <strong className={avail > 0 ? 'text-emerald-700 font-bold' : 'text-rose-600 font-bold'}>
                              {avail}
                            </strong>{' '}
                            of <span className="font-semibold">{total}</span> available
                          </span>
                          {/* Mini visual fill bar */}
                          <div className="w-24 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-300 ${
                                avail === 0
                                  ? 'bg-rose-500'
                                  : avail < total
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              }`}
                              style={{ width: `${total > 0 ? Math.min(100, Math.round((avail / total) * 100)) : 0}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="table-cell">
                        <StatusBadge status={statusLabel} />
                      </td>

                      {/* Available Date */}
                      <td className="table-cell text-xs font-medium text-slate-600 whitespace-nowrap">
                        {formatDate(v.available_date || v.availableDate)}
                      </td>

                      {/* Quick Actions */}
                      <td className="table-cell">
                        <div className="flex items-center gap-1">
                          {/* Book 1 */}
                          <button
                            title="Book 1 vehicle"
                            disabled={isBusy || avail <= 0 || !isActive || v.brokerSummary?.status === 'inactive' || v.brokerSummary?.isArchived}
                            onClick={() => handleBook(v)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md border border-rose-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <MinusCircle className="w-3.5 h-3.5" /> Book 1
                          </button>

                          {/* Release 1 */}
                          <button
                            title="Release 1 vehicle"
                            disabled={isBusy || avail >= total}
                            onClick={() => handleRelease(v)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md border border-emerald-200 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <PlusCircle className="w-3.5 h-3.5" /> Release 1
                          </button>

                          {/* Active / Inactive Toggle */}
                          <button
                            title={isActive ? 'Mark Unavailable (Deactivate)' : 'Mark Available (Activate)'}
                            disabled={isBusy}
                            onClick={() => handleToggleActive(v)}
                            className={`p-1.5 rounded-md border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                              isActive
                                ? 'text-slate-500 bg-slate-50 hover:bg-slate-100 border-slate-200'
                                : 'text-amber-700 bg-amber-50 hover:bg-amber-100 border-amber-200'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>

                          {/* View details */}
                          <button
                            title="View details"
                            disabled={isBusy}
                            onClick={() => openView(v)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-navy-600 hover:bg-navy-50 transition-colors disabled:opacity-40"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {/* Edit */}
                          <button
                            title="Edit vehicle & quantities"
                            disabled={isBusy}
                            onClick={() => openEdit(v)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-navy-600 hover:bg-navy-50 transition-colors disabled:opacity-40"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete */}
                          <button
                            title="Delete record"
                            disabled={isBusy}
                            onClick={() => openDelete(v)}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ── Server-Side Pagination Controls ── */}
        {!loading && totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100 bg-slate-50/50 text-xs text-slate-600">
            <span>
              Showing {Math.min((page - 1) * 12 + 1, totalCount)}–{Math.min(page * 12, totalCount)} of {totalCount} vehicles
            </span>
            <div className="flex items-center gap-1.5">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <span className="font-semibold text-slate-700 px-2">
                Page {page} of {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center gap-1"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Add Vehicle Modal ── */}
      <Modal isOpen={addModal} onClose={() => setAddModal(false)} title="Add Vehicle Entry" size="lg">
        <VehicleForm
          form={form}
          setField={setField}
          errors={errors}
          selectedBroker={selectedBroker}
          brokerOptions={brokerFormOptions}
          typeOptions={TYPE_OPTIONS}
          isEdit={false}
          brokersLoading={brokersLoading}
        />
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setAddModal(false)} disabled={submitting}>Cancel</SecondaryButton>
          <PrimaryButton onClick={handleAdd} disabled={submitting}>
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Record Vehicle Entry'}
          </PrimaryButton>
        </div>
      </Modal>

      {/* ── Edit Vehicle Modal ── */}
      <Modal isOpen={editModal} onClose={() => setEditModal(false)} title="Edit Vehicle Entry" size="lg">
        <VehicleForm
          form={form}
          setField={setField}
          errors={errors}
          selectedBroker={selectedBroker}
          brokerOptions={brokerFormOptions}
          typeOptions={TYPE_OPTIONS}
          isEdit={true}
          brokersLoading={false}
        />
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setEditModal(false)} disabled={submitting}>Cancel</SecondaryButton>
          <PrimaryButton onClick={handleEdit} disabled={submitting}>
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save Changes'}
          </PrimaryButton>
        </div>
      </Modal>

      {/* ── View Modal ── */}
      <Modal isOpen={viewModal} onClose={() => setViewModal(false)} title="Vehicle Details" size="md">
        {selected && (
          <div className="p-6 space-y-3">
            {[
              ['Transporter / Broker', selected.company_name || selected.brokerSummary?.companyName || '—'],
              ['Contact Person', selected.contact_person || selected.brokerSummary?.name || '—'],
              ['Mobile Number', selected.broker_mobile || selected.brokerSummary?.mobile || '—'],
              ['Vehicle Type', selected.vehicle_type || selected.vehicleType],
              ['Weight Capacity', `${selected.weight_capacity || selected.capacityTons} Tons`],
              ['Total Quantity', `${selected.quantity ?? selected.totalQuantity ?? 0} vehicle(s)`],
              ['Available Quantity', `${selected.available_quantity ?? selected.availableQuantity ?? 0} vehicle(s)`],
              ['Availability Status', selected.availabilityStatus || selected.status],
              ['Active Status', (selected.isActive !== false ? 'Active' : 'Inactive')],
              ['Available Date', formatDate(selected.available_date || selected.availableDate)],
              ['Routes Served', (selected.servesAllRoutes !== false && selected.serves_all_routes !== false) ? 'All routes of this broker' : (selected.routes?.map((r) => `${r.from} → ${r.to}`).join(', ') || 'None (unassigned)')],
              ['Notes', selected.notes || '—'],
            ].map(([l, v]) => (
              <div key={l} className="flex gap-4">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider w-36 flex-shrink-0 pt-0.5">{l}</span>
                <span className="text-sm text-slate-700 font-medium">{v}</span>
              </div>
            ))}
          </div>
        )}
        <div className="flex justify-end px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setViewModal(false)}>Close</SecondaryButton>
        </div>
      </Modal>

      {/* ── Delete Confirmation Modal ── */}
      <Modal isOpen={deleteModal} onClose={() => setDeleteModal(false)} title="Delete Vehicle Entry" size="sm">
        <div className="p-6">
          <p className="text-sm text-slate-700 font-medium">
            Delete this vehicle record? This cannot be undone.
          </p>
          {selected && (
            <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <p><strong>Transporter:</strong> {selected.company_name || selected.brokerSummary?.companyName}</p>
              <p><strong>Type:</strong> {selected.vehicle_type || selected.vehicleType} ({selected.weight_capacity || selected.capacityTons}T)</p>
              <p><strong>Quantity:</strong> {selected.quantity ?? selected.totalQuantity} total</p>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setDeleteModal(false)} disabled={submitting}>Cancel</SecondaryButton>
          <DangerButton onClick={handleDelete} disabled={submitting}>
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Delete'}
          </DangerButton>
        </div>
      </Modal>
    </div>
  );
}

// ── Vehicle Form Component (Routes removed) ──
function VehicleForm({
  form,
  setField,
  errors,
  selectedBroker,
  brokerOptions,
  typeOptions,
  isEdit,
  brokersLoading,
}) {
  return (
    <div className="p-6 grid grid-cols-2 gap-4">
      {(errors.unknownFields || errors.body) && (
        <div className="col-span-2 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 text-red-500" />
          <span>{errors.unknownFields || errors.body}</span>
        </div>
      )}

      {/* Broker Selection (disabled on Edit) */}
      <div className="col-span-2">
        <FormSelect
          id="broker_id"
          label="Transporter / Broker"
          required
          disabled={isEdit}
          value={form.broker_id}
          onChange={(e) => setField('broker_id', e.target.value)}
          options={brokerOptions}
          placeholder={brokersLoading ? 'Loading active brokers...' : '— Select active broker —'}
          error={errors.broker || errors.broker_id}
        />
        {isEdit && (
          <p className="text-[11px] text-slate-400 mt-1 italic">
            Broker ownership is locked after creation.
          </p>
        )}
      </div>

      {/* Auto-filled broker identity card */}
      {selectedBroker && (
        <div className="col-span-2 grid grid-cols-3 gap-3 bg-navy-50 border border-navy-100 rounded-lg p-3">
          <div>
            <p className="text-[10px] uppercase font-semibold text-navy-500">Company</p>
            <p className="text-sm text-navy-800 font-bold truncate">
              {selectedBroker.company_name || selectedBroker.companyName}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase font-semibold text-navy-500">Contact</p>
            <p className="text-sm text-navy-800 truncate">
              {selectedBroker.contact_person || selectedBroker.contactPerson || selectedBroker.name || '—'}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase font-semibold text-navy-500">Mobile</p>
            <p className="text-sm text-navy-800 font-mono font-medium">
              {selectedBroker.mobile}
            </p>
          </div>
        </div>
      )}

      {/* Vehicle Type & Weight Capacity */}
      <FormSelect
        id="vehicle_type"
        label="Vehicle Type"
        required
        value={form.vehicle_type}
        onChange={(e) => setField('vehicle_type', e.target.value)}
        options={typeOptions}
        error={errors.vehicleType || errors.vehicle_type}
      />

      <FormInput
        id="weight_capacity"
        label="Weight Capacity (Tons)"
        required
        type="number"
        step="0.5"
        min="0.1"
        value={form.weight_capacity}
        onChange={(e) => setField('weight_capacity', e.target.value)}
        placeholder="e.g. 20"
        error={errors.capacityTons || errors.weight_capacity}
      />

      {/* Total Quantity & Available Quantity */}
      <FormInput
        id="quantity"
        label="Total Quantity (Fleet Size)"
        required
        type="number"
        min="0"
        value={form.quantity}
        onChange={(e) => {
          const val = e.target.value;
          setField('quantity', val);
          if (!isEdit && (form.available_quantity === '' || form.available_quantity === form.quantity)) {
            setField('available_quantity', val);
          }
        }}
        placeholder="e.g. 5"
        error={errors.totalQuantity || errors.quantity}
      />

      <FormInput
        id="available_quantity"
        label="Available Quantity (Ready for Load)"
        required
        type="number"
        min="0"
        value={form.available_quantity}
        onChange={(e) => setField('available_quantity', e.target.value)}
        placeholder="e.g. 3"
        error={errors.availableQuantity || errors.available_quantity}
      />

      {/* Available Date */}
      <FormInput
        id="available_date"
        label="Available Date"
        type="date"
        value={form.available_date}
        onChange={(e) => setField('available_date', e.target.value)}
        error={errors.availableDate || errors.available_date}
      />

      {/* Active Toggle */}
      <FormSelect
        id="isActive"
        label="Operational Status"
        value={form.isActive ? 'true' : 'false'}
        onChange={(e) => setField('isActive', e.target.value === 'true')}
        options={[
          { value: 'true', label: 'Active (Available for Operations)' },
          { value: 'false', label: 'Inactive / Grounded' },
        ]}
      />

      {/* Routes this vehicle serves */}
      <div className="col-span-2 border border-slate-200 rounded-lg p-3 bg-slate-50">
        <label className="block text-xs font-semibold text-slate-700 mb-2">
          Routes this vehicle serves <span className="text-red-500">*</span>
        </label>
        <div className="flex items-center gap-4 text-xs font-medium text-slate-700 mb-2">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="va_servesAllRoutes"
              checked={form.servesAllRoutes !== false}
              onChange={() => setField('servesAllRoutes', true)}
              className="text-navy-600 focus:ring-navy-500"
            />
            <span>All routes of this broker</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              name="va_servesAllRoutes"
              checked={form.servesAllRoutes === false}
              onChange={() => setField('servesAllRoutes', false)}
              className="text-navy-600 focus:ring-navy-500"
            />
            <span>Specific routes only</span>
          </label>
        </div>

        {form.servesAllRoutes === false && (
          <div className="mt-2 pt-2 border-t border-slate-200">
            {(!selectedBroker?.routes || selectedBroker.routes.length === 0) ? (
              <p className="text-xs text-amber-600 italic">
                This broker has no routes registered. Please add routes to the broker or select "All routes".
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {selectedBroker.routes.map((r, idx) => {
                  const isChecked = (form.routes || []).some(
                    (vr) => vr.from?.toLowerCase() === r.from?.toLowerCase() && vr.to?.toLowerCase() === r.to?.toLowerCase()
                  );
                  return (
                    <label key={idx} className="flex items-center gap-2 p-1.5 bg-white rounded border border-slate-200 text-xs text-slate-700 cursor-pointer hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          const cur = form.routes || [];
                          if (e.target.checked) {
                            setField('routes', [...cur, { from: r.from, to: r.to }]);
                          } else {
                            setField(
                              'routes',
                              cur.filter(
                                (vr) => !(vr.from?.toLowerCase() === r.from?.toLowerCase() && vr.to?.toLowerCase() === r.to?.toLowerCase())
                              )
                            );
                          }
                        }}
                        className="rounded text-navy-600 focus:ring-navy-500"
                      />
                      <span className="truncate">{r.from} → {r.to}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {errors.routes && (
          <p className="text-xs text-red-600 mt-1.5">{errors.routes}</p>
        )}
      </div>

      {/* Notes */}
      <FormTextarea
        id="notes"
        label="Fleet Notes"
        value={form.notes || ''}
        onChange={(e) => setField('notes', e.target.value)}
        placeholder="Body specifications (e.g. 32ft MXL, container high bed), GPS status, driver details..."
        error={errors.notes}
        className="col-span-2"
        rows={2}
      />
    </div>
  );
}
