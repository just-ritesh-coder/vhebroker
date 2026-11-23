import React, { useState, useContext, useMemo, useEffect, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus, Eye, Pencil, Users, Truck, MapPin, MessageCircle,
  Weight, ChevronDown, ChevronUp, Power, AlertTriangle,
  Building2, Phone, FileText, Route, Filter, X, RotateCcw,
  MoreVertical, Archive, Loader2,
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
import { brokerService } from '../services/brokerService';
import { vehicleService } from '../services/vehicleService';
import { summarizeRouteFleet } from '../utils/routeFleet.mjs';
import { localDateInputValue } from '../utils/dateInput.mjs';
import {
  INDIAN_STATES, INDIAN_CITIES, VEHICLE_TYPES,
} from '../data/sampleData';

const STATE_OPTIONS = INDIAN_STATES.map((s) => ({ value: s, label: s }));
const CITY_FORM_OPTIONS = INDIAN_CITIES.map((c) => ({ value: c, label: c }));
const VEHICLE_TYPE_FORM_OPTIONS = VEHICLE_TYPES.map((t) => ({ value: t, label: t }));

const EMPTY_FORM = {
  company_name: '', contact_person: '', mobile: '', alt_mobile: '',
  address: '', city: '', state: '', gst_number: '', notes: '', status: 'active',
  routes: [],
};

const EMPTY_VEHICLE_FORM = {
  weight_capacity: '15',
  vehicle_type: 'Open Body',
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

export default function BrokerManagement() {
  const showToast = useContext(ToastContext);

  // ── Server-side Broker Data State ──
  const [brokers, setBrokers] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const brokerRequestId = useRef(0);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [archivedConflictId, setArchivedConflictId] = useState(null);

  // ── Global Stats State ──
  const [stats, setStats] = useState({ totalBrokers: 0, activeBrokers: 0, availableVehicles: 0 });
  const [statsLoading, setStatsLoading] = useState(true);

  // ── Search & Filter States (Debounced 300ms for search) ──
  const [searchParams, setSearchParams] = useSearchParams();
  const profileId = searchParams.get('profile');
  const initialQuery = searchParams.get('q') || '';
  const [search, setSearch] = useState(initialQuery);
  const [debouncedSearch, setDebouncedSearch] = useState(initialQuery);
  const [filterCity, setFilterCity] = useState('All');
  const [filterState, setFilterState] = useState('All');
  const [filterVehicleType, setFilterVehicleType] = useState('All');
  const [filterRoute, setFilterRoute] = useState('All');
  const [filterAvailability, setFilterAvailability] = useState('All');
  const [filterBrokerStatus, setFilterBrokerStatus] = useState('All');
  const [showArchived, setShowArchived] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  // ── Modals State ──
  const [addModal, setAddModal]               = useState(false);
  const [editModal, setEditModal]             = useState(false);
  const [viewModal, setViewModal]             = useState(false);
  const [archiveModal, setArchiveModal]       = useState(false);
  const [addVehicleModal, setAddVehicleModal] = useState(false);

  const [selected, setSelected]               = useState(null);
  const [selectedVehicles, setSelectedVehicles] = useState([]);
  const [selectedSummary, setSelectedSummary]   = useState(null);
  const [viewLoading, setViewLoading]         = useState(false);

  const [form, setForm]                       = useState(EMPTY_FORM);
  const [vehicleForm, setVehicleForm]         = useState(EMPTY_VEHICLE_FORM);
  const [errors, setErrors]                   = useState({});
  const [vehicleErrors, setVehicleErrors]     = useState({});

  // ── Debounce Search Query 300ms ──
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // ── Sync Quick Search URL Query Parameter ──
  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null && q !== search) {
      setSearch(q);
      setDebouncedSearch(q);
      setPage(1);
    }
  }, [searchParams]);

  // ── Fetch Broker Stats ──
  const fetchStats = async () => {
    setStatsLoading(true);
    try {
      const data = await brokerService.stats();
      setStats(data || { totalBrokers: 0, activeBrokers: 0, availableVehicles: 0 });
    } catch (_) {
      // Ignored for offline banners
    } finally {
      setStatsLoading(false);
    }
  };

  // ── Fetch Brokers from Server ──
  const fetchBrokers = async () => {
    const requestId = ++brokerRequestId.current;
    setLoading(true);
    setError(null);
    try {
      const data = await brokerService.list({
        page,
        limit: 12,
        q: debouncedSearch.trim() || undefined,
        city: filterCity !== 'All' ? filterCity : undefined,
        state: filterState !== 'All' ? filterState : undefined,
        vehicleType: filterVehicleType !== 'All' ? filterVehicleType : undefined,
        route: filterRoute !== 'All' ? filterRoute : undefined,
        availability: filterAvailability !== 'All' ? filterAvailability : undefined,
        status: filterBrokerStatus !== 'All' ? filterBrokerStatus : undefined,
        archived: showArchived ? 'true' : 'false',
      });

      if (requestId === brokerRequestId.current) {
        setBrokers(data?.brokers || []);
        setTotalCount(data?.total || 0);
        setTotalPages(data?.pages || 1);
      }
    } catch (err) {
      if (requestId === brokerRequestId.current) {
        setError(err.message || 'Server unreachable. Please check backend connection.');
      }
    } finally {
      if (requestId === brokerRequestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchBrokers();
  }, [
    page,
    debouncedSearch,
    filterCity,
    filterState,
    filterVehicleType,
    filterRoute,
    filterAvailability,
    filterBrokerStatus,
    showArchived,
  ]);

  useEffect(() => {
    fetchStats();
  }, []);

  // ── Dynamic Options ──
  const cityOptions = useMemo(() => [
    { value: 'All', label: 'All Cities' },
    ...INDIAN_CITIES.map((c) => ({ value: c, label: c })),
  ], []);

  const stateFilterOptions = useMemo(() => [
    { value: 'All', label: 'All States' },
    ...INDIAN_STATES.map((s) => ({ value: s, label: s })),
  ], []);

  const vehicleTypeFilterOptions = useMemo(() => [
    { value: 'All', label: 'All Vehicle Types' },
    ...VEHICLE_TYPES.map((t) => ({ value: t, label: t })),
  ], []);

  const availabilityFilterOptions = [
    { value: 'All', label: 'All Fleet Status' },
    { value: 'Available', label: 'Available' },
    { value: 'Partially Available', label: 'Partially Available' },
    { value: 'Unavailable', label: 'Unavailable' },
  ];

  const brokerStatusFilterOptions = [
    { value: 'All', label: 'All Broker Status' },
    { value: 'active', label: 'Active Brokers' },
    { value: 'inactive', label: 'Inactive Brokers' },
  ];

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (search.trim()) count++;
    if (filterCity !== 'All') count++;
    if (filterState !== 'All') count++;
    if (filterVehicleType !== 'All') count++;
    if (filterRoute !== 'All') count++;
    if (filterAvailability !== 'All') count++;
    if (filterBrokerStatus !== 'All') count++;
    if (showArchived) count++;
    return count;
  }, [search, filterCity, filterState, filterVehicleType, filterRoute, filterAvailability, filterBrokerStatus, showArchived]);

  function clearAllFilters() {
    setSearch('');
    setDebouncedSearch('');
    setFilterCity('All');
    setFilterState('All');
    setFilterVehicleType('All');
    setFilterRoute('All');
    setFilterAvailability('All');
    setFilterBrokerStatus('All');
    setShowArchived(false);
    setPage(1);
  }

  // ── Form Validation (Client-Side) ──
  function validate(f) {
    const e = {};
    if (!f.company_name?.trim()) e.company_name = 'Required';
    if (!f.contact_person?.trim()) e.contact_person = 'Required';
    if (!f.mobile?.trim()) e.mobile = 'Required';
    else if (!/^[6-9]\d{9}$/.test(f.mobile.trim())) e.mobile = 'Enter valid 10-digit Indian mobile';
    return e;
  }
  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  // ── Open Modals ──
  function openAdd() {
    setForm(EMPTY_FORM);
    setErrors({});
    setApiError(null);
    setArchivedConflictId(null);
    setAddModal(true);
  }

  function openEdit(broker) {
    setSelected(broker);
    setForm({
      company_name: broker.company_name || broker.companyName || '',
      contact_person: broker.contact_person || broker.contactPerson || '',
      mobile: broker.mobile || '',
      alt_mobile: broker.alt_mobile || broker.alternateMobile || '',
      address: broker.address || '',
      city: broker.city || '',
      state: broker.state || '',
      gst_number: broker.gst_number || broker.gstin || '',
      notes: broker.notes || '',
      status: broker.status || 'active',
      routes: Array.isArray(broker.routes) ? broker.routes.map((r) => ({ from: r.from, to: r.to })) : [],
    });
    setErrors({});
    setApiError(null);
    setArchivedConflictId(null);
    setEditModal(true);
  }

  const openView = useCallback(async (broker) => {
    setSelected(broker.companyName || broker.company_name ? broker : null);
    setSelectedVehicles([]);
    setSelectedSummary(broker.vehicleSummary || null);
    setViewLoading(true);
    setViewModal(true);

    try {
      const data = await brokerService.getById(broker.id || broker._id);
      if (data?.broker) setSelected(data.broker);
      if (data?.vehicles) setSelectedVehicles(data.vehicles);
      if (data?.summary) setSelectedSummary(data.summary);
    } catch (err) {
      showToast(err.message || 'Failed to load full profile', 'error');
    } finally {
      setViewLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (profileId) openView({ id: profileId });
  }, [profileId, openView]);

  function closeView() {
    setViewModal(false);
    if (profileId) {
      const params = new URLSearchParams(searchParams);
      params.delete('profile');
      setSearchParams(params, { replace: true });
    }
  }

  function openArchive(broker) {
    setSelected(broker);
    setArchiveModal(true);
  }

  // ── Create & Update Handlers ──
  async function handleAdd() {
    const e = validate(form);
    if (Object.keys(e).length) { setErrors(e); return; }

    setSubmitting(true);
    setApiError(null);
    setArchivedConflictId(null);

    try {
      await brokerService.create(form);
      setAddModal(false);
      showToast('Broker added successfully!', 'success');
      fetchBrokers();
      fetchStats();
    } catch (err) {
      if (err.data?.error?.details?.archivedBrokerId) {
        setArchivedConflictId(err.data.error.details.archivedBrokerId);
      }
      if (err.data?.error?.details && typeof err.data.error.details === 'object' && !err.data.error.details.archivedBrokerId) {
        setErrors(err.data.error.details);
      }
      setApiError(err.message || 'Failed to save broker');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEdit() {
    const e = validate(form);
    if (Object.keys(e).length) { setErrors(e); return; }

    setSubmitting(true);
    setApiError(null);
    setArchivedConflictId(null);

    try {
      await brokerService.update(selected.id || selected._id, form);
      setEditModal(false);
      showToast('Broker updated successfully!', 'success');
      fetchBrokers();
      fetchStats();
    } catch (err) {
      if (err.data?.error?.details?.archivedBrokerId) {
        setArchivedConflictId(err.data.error.details.archivedBrokerId);
      }
      if (err.data?.error?.details && typeof err.data.error.details === 'object' && !err.data.error.details.archivedBrokerId) {
        setErrors(err.data.error.details);
      }
      setApiError(err.message || 'Failed to update broker');
    } finally {
      setSubmitting(false);
    }
  }

  // ── Archive & Restore Handlers ──
  async function handleArchive() {
    if (!selected) return;
    setSubmitting(true);
    try {
      await brokerService.archive(selected.id || selected._id);
      setArchiveModal(false);
      showToast(`${selected.company_name} archived`, 'info');
      fetchBrokers();
      fetchStats();
    } catch (err) {
      showToast(err.message || 'Failed to archive broker', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRestore(brokerId) {
    setSubmitting(true);
    try {
      await brokerService.restore(brokerId);
      showToast('Broker restored successfully!', 'success');
      fetchBrokers();
      fetchStats();
    } catch (err) {
      showToast(err.message || 'Failed to restore broker', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  // ── Activate / Deactivate Status ──
  async function toggleStatus(broker) {
    const nextStatus = broker.status === 'active' ? 'inactive' : 'active';
    try {
      await brokerService.setStatus(broker.id || broker._id, nextStatus);
      showToast(`${broker.company_name} marked ${nextStatus}`, 'success');
      fetchBrokers();
      fetchStats();
    } catch (err) {
      showToast(err.message || 'Failed to update status', 'error');
    }
  }

  // ── WhatsApp Contact ──
  function openWhatsApp(broker) {
    const phone = (broker.mobile || '').replace(/\D/g, '');
    const cleanPhone = phone.startsWith('91') ? phone : `91${phone}`;
    const text = encodeURIComponent(
      `Hello ${broker.contact_person || 'Sir'} ji (${broker.company_name}),\n\n` +
      `This is from Veer Hanuman Express Transport.\n` +
      `We would like to check your current vehicle availability.\n\n` +
      `Please share updated status.\n\nRegards,\nVeer Hanuman Express`
    );
    window.open(`https://wa.me/${cleanPhone}?text=${text}`, '_blank');
    showToast('Opening WhatsApp...', 'info');
  }

  // ── Connected Vehicle Management for Broker ──
  function openAddVehicleForBroker(broker) {
    setSelected(broker);
    setVehicleForm({
      weight_capacity: '15',
      vehicle_type: 'Open Body',
      quantity: '1',
      available_quantity: '1',
      available_date: localDateInputValue(),
      notes: '',
      isActive: true,
      servesAllRoutes: true,
      routes: [],
    });
    setVehicleErrors({});
    setAddVehicleModal(true);
  }

  async function handleSaveVehicle() {
    if (!selected) return;
    const errs = {};
    const capNum = Number(vehicleForm.weight_capacity);
    if (!vehicleForm.weight_capacity || isNaN(capNum) || capNum <= 0) {
      errs.weight_capacity = 'Enter valid capacity in tons (> 0)';
    }
    const qtyNum = Number(vehicleForm.quantity);
    if (vehicleForm.quantity === '' || isNaN(qtyNum) || !Number.isInteger(qtyNum) || qtyNum < 0) {
      errs.quantity = 'Total quantity must be an integer >= 0';
    }
    const availNum = Number(vehicleForm.available_quantity);
    if (vehicleForm.available_quantity === '' || isNaN(availNum) || !Number.isInteger(availNum) || availNum < 0) {
      errs.available_quantity = 'Available quantity must be an integer >= 0';
    } else if (!errs.quantity && availNum > qtyNum) {
      errs.available_quantity = 'Available quantity cannot exceed total quantity';
    }
    if (vehicleForm.servesAllRoutes === false) {
      if (!vehicleForm.routes || vehicleForm.routes.length === 0) {
        errs.routes = 'Please select at least one route this vehicle serves';
      }
    }

    if (Object.keys(errs).length) { setVehicleErrors(errs); return; }

    setSubmitting(true);
    try {
      const brokerId = selected.id || selected._id;
      await vehicleService.create({
        broker: brokerId,
        vehicleType: vehicleForm.vehicle_type,
        capacityTons: capNum,
        totalQuantity: qtyNum,
        availableQuantity: availNum,
        availableDate: normalizeDateToIso(vehicleForm.available_date),
        notes: vehicleForm.notes?.trim() || '',
        isActive: vehicleForm.isActive,
        servesAllRoutes: vehicleForm.servesAllRoutes !== false,
        routes: vehicleForm.servesAllRoutes === false ? vehicleForm.routes : [],
      });

      setAddVehicleModal(false);
      showToast(`Vehicle recorded for ${selected.company_name || selected.companyName}!`, 'success');
      fetchBrokers();
      fetchStats();

      // If 360 profile modal is open for this broker, refresh its vehicles and summary
      if (viewModal && (selected.id || selected._id) === brokerId) {
        openView(selected);
      }
    } catch (err) {
      if (err.data?.error?.details && typeof err.data.error.details === 'object') {
        setVehicleErrors(err.data.error.details);
      }
      showToast(formatApiErrorMessage(err, 'Failed to save vehicle entry'), 'error');
    } finally {
      setSubmitting(false);
    }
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

      {/* ── Online Error Banner with Retry ── */}
      {error && (
        <div className="mb-5 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between text-xs text-red-700 shadow-sm">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <span className="font-medium">Failed to load brokers: {error}</span>
          </div>
          <button
            onClick={() => { fetchBrokers(); fetchStats(); }}
            className="flex items-center gap-1.5 px-3 py-1 bg-red-100 hover:bg-red-200 text-red-800 rounded-lg font-semibold transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {/* ── Overview Stats ── */}
      <div className="grid grid-cols-3 gap-4 mb-5">
        <StatCard
          title="Total Brokers"
          value={statsLoading ? '—' : stats.totalBrokers}
          subtitle="Registered partners"
          icon={<Users className="w-5 h-5" />}
          color="navy"
        />
        <StatCard
          title="Active Brokers"
          value={statsLoading ? '—' : stats.activeBrokers}
          subtitle="Currently active"
          icon={<Users className="w-5 h-5" />}
          color="green"
        />
        <StatCard
          title="Available Vehicles"
          value={statsLoading ? '—' : stats.availableVehicles}
          subtitle="Ready for loading"
          icon={<Truck className="w-5 h-5" />}
          color="blue"
        />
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

          {/* Archived Toggle */}
          <button
            onClick={() => {
              setShowArchived((v) => !v);
              setPage(1);
            }}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
              showArchived
                ? 'bg-amber-50 text-amber-800 border-amber-300'
                : 'text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
            title="Toggle between active and archived brokers"
          >
            <Archive className="w-4 h-4" />
            {showArchived ? 'Viewing Archived' : 'Archived'}
          </button>

          {/* Filters Collapsible */}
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
            Showing <strong className="text-slate-800">{brokers.length}</strong> of {totalCount} brokers
          </span>
        </div>

        {/* ── Filter Dropdowns (Collapsible) ── */}
        {showFilters && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-4 gap-3">
            <div>
              <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">City</label>
              <FilterDropdown value={filterCity} onChange={(v) => { setFilterCity(v); setPage(1); }} options={cityOptions} className="w-full" />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">State</label>
              <FilterDropdown value={filterState} onChange={(v) => { setFilterState(v); setPage(1); }} options={stateFilterOptions} className="w-full" />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">Vehicle Type</label>
              <FilterDropdown value={filterVehicleType} onChange={(v) => { setFilterVehicleType(v); setPage(1); }} options={vehicleTypeFilterOptions} className="w-full" />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">Fleet Availability</label>
              <FilterDropdown value={filterAvailability} onChange={(v) => { setFilterAvailability(v); setPage(1); }} options={availabilityFilterOptions} className="w-full" />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">Broker Status</label>
              <FilterDropdown value={filterBrokerStatus} onChange={(v) => { setFilterBrokerStatus(v); setPage(1); }} options={brokerStatusFilterOptions} className="w-full" />
            </div>
            <div className="col-span-3 flex items-end">
              <button
                onClick={clearAllFilters}
                disabled={activeFilterCount === 0}
                className="py-2 px-4 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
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
            {showArchived && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800 border border-amber-300">
                Status: Archived
                <button onClick={() => { setShowArchived(false); setPage(1); }}><X className="w-3 h-3 hover:text-amber-900" /></button>
              </span>
            )}
            {filterCity !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                City: {filterCity}
                <button onClick={() => { setFilterCity('All'); setPage(1); }}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            {filterState !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                State: {filterState}
                <button onClick={() => { setFilterState('All'); setPage(1); }}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            {filterVehicleType !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                Type: {filterVehicleType}
                <button onClick={() => { setFilterVehicleType('All'); setPage(1); }}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            {filterAvailability !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                Fleet: {filterAvailability}
                <button onClick={() => { setFilterAvailability('All'); setPage(1); }}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            {filterBrokerStatus !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                Status: {filterBrokerStatus === 'active' ? 'Active' : 'Inactive'}
                <button onClick={() => { setFilterBrokerStatus('All'); setPage(1); }}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            <button onClick={clearAllFilters} className="text-[11px] text-navy-600 hover:underline font-semibold ml-1">
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* ── Broker Cards Grid / Loading Skeleton / Empty States ── */}
      {loading ? (
        <div className="grid grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="card p-5 animate-pulse space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 bg-slate-200 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-slate-200 rounded w-3/4" />
                  <div className="h-3 bg-slate-100 rounded w-1/2" />
                </div>
              </div>
              <div className="space-y-2 pt-2">
                <div className="h-3 bg-slate-100 rounded w-full" />
                <div className="h-3 bg-slate-100 rounded w-2/3" />
              </div>
            </div>
          ))}
        </div>
      ) : brokers.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title={
              activeFilterCount > 0
                ? 'No brokers match your criteria'
                : showArchived
                ? 'No archived brokers'
                : 'No brokers yet'
            }
            description={
              activeFilterCount > 0
                ? 'No broker cards match the active search or filters. Try adjusting your query or reset all filters.'
                : showArchived
                ? 'There are currently no brokers in the archive.'
                : 'Add your first transporter or broker to start managing your fleet network.'
            }
            action={
              activeFilterCount > 0 ? (
                <SecondaryButton onClick={clearAllFilters} className="mt-2">
                  <RotateCcw className="w-4 h-4" /> Reset All Filters
                </SecondaryButton>
              ) : !showArchived ? (
                <PrimaryButton onClick={openAdd} className="mt-2">
                  <Plus className="w-4 h-4" /> Add First Broker
                </PrimaryButton>
              ) : null
            }
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-5">
            {brokers.map((b) => (
              <BrokerCard
                key={b.id || b._id}
                broker={b}
                fleet={b.vehicleSummary}
                isArchivedView={showArchived}
                onView={() => openView(b)}
                onEdit={() => openEdit(b)}
                onAddVehicle={() => openAddVehicleForBroker(b)}
                onArchive={() => openArchive(b)}
                onRestore={() => handleRestore(b.id || b._id)}
                onToggleStatus={() => toggleStatus(b)}
                onWhatsApp={() => openWhatsApp(b)}
              />
            ))}
          </div>

          {/* ── Server-Side Pagination Controls ── */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 mt-6 border-t border-slate-200 text-xs">
              <span className="text-slate-500 font-medium">
                Page <strong className="text-slate-800">{page}</strong> of <strong className="text-slate-800">{totalPages}</strong> ({totalCount} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium transition-colors"
                >
                  Previous
                </button>
                <button
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* ── Add Modal ── */}
      <Modal isOpen={addModal} onClose={() => { if (!submitting) setAddModal(false); }} title="Add New Broker" size="lg">
        {apiError && (
          <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start justify-between gap-3">
            <span>{apiError}</span>
            {archivedConflictId && (
              <button
                type="button"
                onClick={() => {
                  const id = archivedConflictId;
                  setAddModal(false);
                  handleRestore(id);
                }}
                className="px-2.5 py-1 bg-navy-600 hover:bg-navy-700 text-white rounded font-medium flex-shrink-0 transition-colors shadow-sm"
              >
                Restore Broker
              </button>
            )}
          </div>
        )}
        <BrokerForm form={form} setField={setField} errors={errors} stateOptions={STATE_OPTIONS} />
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton disabled={submitting} onClick={() => setAddModal(false)}>Cancel</SecondaryButton>
          <PrimaryButton disabled={submitting} onClick={handleAdd}>
            {submitting ? 'Saving...' : 'Save Broker'}
          </PrimaryButton>
        </div>
      </Modal>

      {/* ── Edit Modal ── */}
      <Modal isOpen={editModal} onClose={() => { if (!submitting) setEditModal(false); }} title="Edit Broker" size="lg">
        {apiError && (
          <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start justify-between gap-3">
            <span>{apiError}</span>
            {archivedConflictId && (
              <button
                type="button"
                onClick={() => {
                  const id = archivedConflictId;
                  setEditModal(false);
                  handleRestore(id);
                }}
                className="px-2.5 py-1 bg-navy-600 hover:bg-navy-700 text-white rounded font-medium flex-shrink-0 transition-colors shadow-sm"
              >
                Restore Broker
              </button>
            )}
          </div>
        )}
        <BrokerForm form={form} setField={setField} errors={errors} stateOptions={STATE_OPTIONS} />
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton disabled={submitting} onClick={() => setEditModal(false)}>Cancel</SecondaryButton>
          <PrimaryButton disabled={submitting} onClick={handleEdit}>
            {submitting ? 'Updating...' : 'Update Broker'}
          </PrimaryButton>
        </div>
      </Modal>

      {/* ── Archive Confirmation Modal ── */}
      <Modal isOpen={archiveModal} onClose={() => { if (!submitting) setArchiveModal(false); }} title="Archive Broker" size="sm">
        {selected && (
          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3 p-3 bg-amber-50 border border-amber-200 rounded-xl">
              <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-slate-700">
                Archive <strong className="text-slate-900">{selected.company_name}</strong>? It will be hidden from lists and search. You can restore it later from Archived.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <SecondaryButton disabled={submitting} onClick={() => setArchiveModal(false)}>
                Cancel
              </SecondaryButton>
              <DangerButton disabled={submitting} onClick={handleArchive}>
                {submitting ? 'Archiving...' : 'Archive'}
              </DangerButton>
            </div>
          </div>
        )}
      </Modal>

      {/* ── 360° Broker Profile Modal ── */}
      <Modal isOpen={viewModal} onClose={closeView} title="Broker Profile — 360° View" size="xl">
        {viewLoading ? (
          <div className="p-16 flex flex-col items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-navy-600 mb-2" />
            <p className="text-xs text-slate-500 font-medium">Loading full profile...</p>
          </div>
        ) : selected ? (
          <div className="p-6 space-y-6">
            {/* A. Company Overview */}
            <SectionHeading icon={<Building2 className="w-4 h-4" />} title="Company Overview" />
            <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-xl border border-slate-100">
              <div className={`w-14 h-14 rounded-xl flex items-center justify-center text-white font-bold text-xl flex-shrink-0 ${selected.status === 'active' ? 'bg-navy-600' : 'bg-slate-400'}`}>
                {(selected.company_name || selected.companyName || 'B').charAt(0)}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-slate-800 text-lg">{selected.company_name || selected.companyName}</h3>
                <p className="text-sm text-slate-500">{selected.contact_person || selected.contactPerson}</p>
              </div>
              <StatusBadge status={selected.status} />
            </div>
            <div className="grid grid-cols-3 gap-3 text-sm">
              <DetailGrid label="Broker Name" value={selected.contact_person || selected.contactPerson} />
              <DetailGrid label="Company Name" value={selected.company_name || selected.companyName} />
              <DetailGrid label="GSTIN" value={selected.gst_number || selected.gstin || '—'} />
              <DetailGrid label="Status" value={selected.status === 'active' ? 'Active' : 'Inactive'} />
              <DetailGrid label="Registered On" value={formatDate(selected.created_at || selected.createdAt)} />
            </div>

            {/* B. Contact Information */}
            <SectionHeading icon={<Phone className="w-4 h-4" />} title="Contact Information" />
            <div className="grid grid-cols-3 gap-3 text-sm">
              <DetailGrid label="Primary Mobile" value={selected.mobile} />
              <DetailGrid label="Alternate Mobile" value={selected.alt_mobile || selected.alternateMobile || '—'} />
              <DetailGrid label="City" value={selected.city || '—'} />
              <DetailGrid label="State" value={selected.state || '—'} />
              <div className="col-span-2"><DetailGrid label="Full Address" value={selected.address || '—'} /></div>
              <div className="col-span-3"><DetailGrid label="Notes" value={selected.notes || '—'} /></div>
            </div>

            {/* C. Fleet Capability Summary */}
            <SectionHeading icon={<Truck className="w-4 h-4" />} title="Fleet Capability Summary" />
            <FleetCapabilitySummary vehicles={selectedVehicles} summary={selectedSummary} />

            {/* D. Supported Routes */}
            <SectionHeading icon={<Route className="w-4 h-4" />} title="Supported Routes" />
            <SupportedRoutesSection broker={selected} summary={selectedSummary} />

            {/* E. Vehicle Availability Records */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <SectionHeading icon={<FileText className="w-4 h-4" />} title={`Vehicle Availability Records (${selectedVehicles.length})`} />
              <button
                onClick={() => openAddVehicleForBroker(selected)}
                className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-navy-600 rounded-lg hover:bg-navy-700 transition-colors shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" /> Add Vehicle Record
              </button>
            </div>
            <VehicleRecordsTable vehicles={selectedVehicles} />
          </div>
        ) : null}
        <div className="flex justify-between items-center px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <div className="flex gap-2">
            <button onClick={() => { closeView(); if (selected) openEdit(selected); }} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 rounded-lg hover:bg-navy-50 hover:text-navy-700 transition-colors border border-slate-200">
              <Pencil className="w-3.5 h-3.5" /> Edit Broker
            </button>
            {selected && (
              <button onClick={() => openWhatsApp(selected)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors shadow-sm">
                <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
              </button>
            )}
          </div>
          <SecondaryButton onClick={closeView}>Close</SecondaryButton>
        </div>
      </Modal>

      {/* ── Add Vehicle for Broker Modal ── */}
      <Modal isOpen={addVehicleModal} onClose={() => setAddVehicleModal(false)} title={`Add Vehicle Entry — ${selected?.company_name || selected?.companyName}`} size="lg">
        {selected && (
          <div className="p-6 grid grid-cols-2 gap-4">
            <div className="col-span-2 bg-navy-50 border border-navy-100 rounded-lg p-3">
              <p className="text-xs text-navy-600 font-medium">Adding vehicle for broker:</p>
              <p className="text-sm text-navy-900 font-bold">{selected.company_name || selected.companyName} ({selected.contact_person || selected.contactPerson || selected.name}) • {selected.mobile}</p>
            </div>

            {(vehicleErrors.unknownFields || vehicleErrors.body || vehicleErrors.broker) && (
              <div className="col-span-2 p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 text-red-500" />
                <span>{vehicleErrors.unknownFields || vehicleErrors.body || vehicleErrors.broker}</span>
              </div>
            )}

            <FormSelect
              id="v_type"
              label="Vehicle Type"
              required
              value={vehicleForm.vehicle_type}
              onChange={(e) => setVehicleForm((f) => ({ ...f, vehicle_type: e.target.value }))}
              options={VEHICLE_TYPE_FORM_OPTIONS}
              error={vehicleErrors.vehicleType || vehicleErrors.vehicle_type}
            />

            <FormInput
              id="v_weight"
              label="Weight Capacity (Tons)"
              required
              type="number"
              step="0.5"
              min="0.1"
              value={vehicleForm.weight_capacity}
              onChange={(e) => setVehicleForm((f) => ({ ...f, weight_capacity: e.target.value }))}
              error={vehicleErrors.capacityTons || vehicleErrors.weight_capacity}
              placeholder="e.g. 25"
            />

            <FormInput
              id="v_qty"
              label="Total Quantity (Fleet Size)"
              required
              type="number"
              min="0"
              value={vehicleForm.quantity}
              onChange={(e) => {
                const val = e.target.value;
                setVehicleForm((f) => ({
                  ...f,
                  quantity: val,
                  ...(f.available_quantity === '' || f.available_quantity === f.quantity ? { available_quantity: val } : {}),
                }));
              }}
              error={vehicleErrors.totalQuantity || vehicleErrors.quantity}
            />

            <FormInput
              id="v_avail_qty"
              label="Available Quantity (Ready for Load)"
              required
              type="number"
              min="0"
              value={vehicleForm.available_quantity}
              onChange={(e) => setVehicleForm((f) => ({ ...f, available_quantity: e.target.value }))}
              error={vehicleErrors.availableQuantity || vehicleErrors.available_quantity}
            />

            <FormInput
              id="v_date"
              label="Available From Date"
              type="date"
              value={vehicleForm.available_date}
              onChange={(e) => setVehicleForm((f) => ({ ...f, available_date: e.target.value }))}
              error={vehicleErrors.availableDate || vehicleErrors.available_date}
            />

            <FormSelect
              id="v_active"
              label="Operational Status"
              value={vehicleForm.isActive ? 'true' : 'false'}
              onChange={(e) => setVehicleForm((f) => ({ ...f, isActive: e.target.value === 'true' }))}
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
                    name="modal_servesAllRoutes"
                    checked={vehicleForm.servesAllRoutes !== false}
                    onChange={() => setVehicleForm((f) => ({ ...f, servesAllRoutes: true }))}
                    className="text-navy-600 focus:ring-navy-500"
                  />
                  <span>All routes of this broker</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="modal_servesAllRoutes"
                    checked={vehicleForm.servesAllRoutes === false}
                    onChange={() => setVehicleForm((f) => ({ ...f, servesAllRoutes: false }))}
                    className="text-navy-600 focus:ring-navy-500"
                  />
                  <span>Specific routes only</span>
                </label>
              </div>

              {vehicleForm.servesAllRoutes === false && (
                <div className="mt-2 pt-2 border-t border-slate-200">
                  {(!selected?.routes || selected.routes.length === 0) ? (
                    <p className="text-xs text-amber-600 italic">This broker has no routes configured. Please add routes to the broker first or select "All routes".</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {selected.routes.map((r, idx) => {
                        const isChecked = (vehicleForm.routes || []).some(
                          (vr) => vr.from.toLowerCase() === r.from.toLowerCase() && vr.to.toLowerCase() === r.to.toLowerCase()
                        );
                        return (
                          <label key={idx} className="flex items-center gap-2 p-1.5 bg-white rounded border border-slate-200 text-xs text-slate-700 cursor-pointer hover:bg-slate-50">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                setVehicleForm((f) => {
                                  const cur = f.routes || [];
                                  if (e.target.checked) {
                                    return { ...f, routes: [...cur, { from: r.from, to: r.to }] };
                                  } else {
                                    return {
                                      ...f,
                                      routes: cur.filter(
                                        (vr) => !(vr.from.toLowerCase() === r.from.toLowerCase() && vr.to.toLowerCase() === r.to.toLowerCase())
                                      ),
                                    };
                                  }
                                });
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
              {vehicleErrors.routes && (
                <p className="text-xs text-red-600 mt-1.5">{vehicleErrors.routes}</p>
              )}
            </div>

            <FormInput
              id="v_notes"
              label="Notes"
              value={vehicleForm.notes}
              onChange={(e) => setVehicleForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="GPS enabled, container details, etc."
              error={vehicleErrors.notes}
              className="col-span-2"
            />
          </div>
        )}
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setAddVehicleModal(false)} disabled={submitting}>Cancel</SecondaryButton>
          <PrimaryButton onClick={handleSaveVehicle} disabled={submitting}>
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Record Vehicle Entry'}
          </PrimaryButton>
        </div>
      </Modal>
    </div>
  );
}

// ── Smart Broker Card with Action Menu & Contrast Polish ──
const MAX_ROUTES_SHOWN = 3;

function BrokerCard({
  broker,
  fleet,
  isArchivedView,
  onView,
  onEdit,
  onAddVehicle,
  onArchive,
  onRestore,
  onToggleStatus,
  onWhatsApp,
}) {
  const [showAllRoutes, setShowAllRoutes] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const b = broker;
  const hasFleet = !!fleet && (fleet.totalQuantity > 0 || (fleet.types && fleet.types.length > 0));

  useEffect(() => {
    function handleClickOutside(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  return (
    <div className="card flex flex-col overflow-hidden hover:shadow-lg transition-shadow duration-200">
      {/* ─ Card Header: Identity ─ */}
      <div className="p-5 pb-3">
        <div className="flex items-start gap-3">
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 text-white font-bold text-base ${b.status === 'active' && !isArchivedView ? 'bg-navy-600' : 'bg-slate-400'}`}>
            {(b.company_name || 'B').charAt(0)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-800 truncate">{b.company_name}</h3>
              <StatusBadge status={isArchivedView ? 'inactive' : b.status} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">{b.contact_person}</p>
          </div>
        </div>

        {/* Contact & Location row (Polished darker text for contrast) */}
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
          <div className="flex items-center gap-1.5 text-slate-700 truncate" title={b.mobile}>
            <span className="font-mono font-medium text-slate-700">{b.mobile}</span>
          </div>
          <div className="flex items-center gap-1 text-slate-700 truncate">
            <MapPin className="w-3 h-3 flex-shrink-0 text-slate-500" />
            <span className="font-medium text-slate-700">{b.city ? `${b.city}, ${b.state || ''}` : '—'}</span>
          </div>
          {b.gst_number && (
            <div className="col-span-2 text-slate-600 truncate" title={b.gst_number}>
              GSTIN: <span className="font-mono font-medium text-slate-700">{b.gst_number}</span>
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
              {(fleet.types || []).map((t) => (
                <span key={t} className="inline-flex items-center text-[11px] font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded-full">
                  {t}
                </span>
              ))}
            </div>
            {/* Stat row */}
            <div className="grid grid-cols-3 gap-2">
              <FleetMiniStat icon={<Weight className="w-3 h-3" />} label="Capacity" value={fleet.capacityRange || fleet.weightRange || '—'} />
              <FleetMiniStat icon={<Truck className="w-3 h-3" />} label="Total Qty" value={fleet.totalQuantity ?? fleet.totalQty ?? 0} />
              <FleetMiniStat
                icon={<Truck className="w-3 h-3" />}
                label="Available"
                value={fleet.availableQuantity ?? fleet.availableQty ?? 0}
                highlight={(fleet.availableQuantity ?? fleet.availableQty ?? 0) > 0}
              />
            </div>
          </>
        ) : (
          <p className="text-xs text-slate-400 italic py-1">No fleet records linked</p>
        )}
      </div>

      {/* ─ Supported Routes (from broker.routes) ─ */}
      {Array.isArray(b.routes) && b.routes.length > 0 && (
        <div className="mx-5 border-t border-slate-100 pt-2.5 pb-3">
          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Routes</p>
          <div className="space-y-1">
            {(showAllRoutes ? b.routes : b.routes.slice(0, MAX_ROUTES_SHOWN)).map((r, idx) => (
              <div key={idx} className="flex items-center gap-1.5 text-xs text-slate-700">
                <MapPin className="w-3 h-3 flex-shrink-0 text-navy-400" />
                <span className="truncate">{typeof r === 'object' ? `${r.from} → ${r.to}` : r}</span>
              </div>
            ))}
          </div>
          {b.routes.length > MAX_ROUTES_SHOWN && (
            <button
              onClick={() => setShowAllRoutes((v) => !v)}
              className="text-[11px] text-navy-600 font-medium mt-1.5 flex items-center gap-0.5 hover:underline"
            >
              {showAllRoutes ? (
                <><ChevronUp className="w-3 h-3" /> Show less</>
              ) : (
                <><ChevronDown className="w-3 h-3" /> +{b.routes.length - MAX_ROUTES_SHOWN} more</>
              )}
            </button>
          )}
        </div>
      )}

      {/* ─ Card Actions: 2 Primaries + "⋯" Menu ─ */}
      <div className="mt-auto border-t border-slate-100 px-5 py-3 flex items-center justify-between bg-slate-50/50">
        <div className="flex items-center gap-2">
          <button
            onClick={onView}
            title="View full broker profile"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 rounded-lg hover:bg-navy-50 hover:text-navy-700 transition-colors border border-slate-200"
          >
            <Eye className="w-3.5 h-3.5" /> View Profile
          </button>
          <button
            onClick={onWhatsApp}
            title="Contact via WhatsApp"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors shadow-sm"
          >
            <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
          </button>
        </div>

        {/* ⋯ Overflow Menu */}
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen((v) => !v)}
            title="More actions"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 border border-slate-200 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 bottom-full mb-1 w-44 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-30 text-xs animate-in fade-in zoom-in-95 duration-100">
              {!isArchivedView ? (
                <>
                  <button
                    onClick={() => { setMenuOpen(false); onEdit(); }}
                    title="Edit broker details"
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5 text-slate-400" /> Edit Broker
                  </button>
                  <button
                    onClick={() => { setMenuOpen(false); onAddVehicle(); }}
                    title="Record a vehicle for this broker"
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 text-slate-400" /> Add Vehicle
                  </button>
                  <button
                    onClick={() => { setMenuOpen(false); onToggleStatus(); }}
                    title={b.status === 'active' ? 'Deactivate broker' : 'Activate broker'}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <Power className={`w-3.5 h-3.5 ${b.status === 'active' ? 'text-amber-500' : 'text-emerald-500'}`} />
                    {b.status === 'active' ? 'Deactivate' : 'Activate'}
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    onClick={() => { setMenuOpen(false); onArchive(); }}
                    title="Archive broker"
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-red-600 hover:bg-red-50 transition-colors"
                  >
                    <Archive className="w-3.5 h-3.5 text-red-500" /> Archive Broker
                  </button>
                </>
              ) : (
                <button
                  onClick={() => { setMenuOpen(false); onRestore(); }}
                  title="Restore broker to active list"
                  className="w-full px-3 py-2 text-left flex items-center gap-2 text-emerald-600 hover:bg-emerald-50 transition-colors font-medium"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-emerald-500" /> Restore Broker
                </button>
              )}
            </div>
          )}
        </div>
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
  const [routeFrom, setRouteFrom] = useState('');
  const [routeTo, setRouteTo] = useState('');
  const [routeError, setRouteError] = useState('');

  const handleAddRoute = () => {
    const f = routeFrom.trim();
    const t = routeTo.trim();

    if (!f || !t) {
      setRouteError('Both origin and destination cities are required');
      return;
    }

    if (f.toLowerCase() === t.toLowerCase()) {
      setRouteError('Origin and destination cannot be the same');
      return;
    }

    const currentRoutes = Array.isArray(form.routes) ? form.routes : [];
    const isDuplicate = currentRoutes.some(
      (r) => r.from.toLowerCase() === f.toLowerCase() && r.to.toLowerCase() === t.toLowerCase()
    );

    if (isDuplicate) {
      setRouteError('This route has already been added');
      return;
    }

    const titleCase = (s) =>
      s.split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');

    setField('routes', [...currentRoutes, { from: titleCase(f), to: titleCase(t) }]);
    setRouteFrom('');
    setRouteTo('');
    setRouteError('');
  };

  const handleRemoveRoute = (index) => {
    const currentRoutes = Array.isArray(form.routes) ? form.routes : [];
    setField('routes', currentRoutes.filter((_, i) => i !== index));
  };

  return (
    <div className="p-6 grid grid-cols-2 gap-4">
      <FormInput id="company_name" label="Company / Transporter Name" required value={form.company_name} onChange={(e) => setField('company_name', e.target.value)} error={errors.company_name || errors.companyName} placeholder="e.g. ABC Transport Co." className="col-span-2" />
      <FormInput id="contact_person" label="Contact Person" required value={form.contact_person} onChange={(e) => setField('contact_person', e.target.value)} error={errors.contact_person || errors.contactPerson} placeholder="Full name" />
      <FormInput id="mobile" label="Mobile Number" required type="tel" maxLength={10} value={form.mobile} onChange={(e) => setField('mobile', e.target.value)} error={errors.mobile} placeholder="10-digit mobile number" />
      <FormInput id="alt_mobile" label="Alternate Mobile" type="tel" maxLength={10} value={form.alt_mobile || ''} onChange={(e) => setField('alt_mobile', e.target.value)} error={errors.alt_mobile || errors.alternateMobile} placeholder="Optional 10-digit mobile" />
      <FormInput id="gst_number" label="GSTIN" value={form.gst_number || ''} onChange={(e) => setField('gst_number', e.target.value)} error={errors.gst_number || errors.gstin} placeholder="e.g. 07AABCS1429B1ZB" />
      <FormInput id="address" label="Office / Garage Address" value={form.address || ''} onChange={(e) => setField('address', e.target.value)} error={errors.address} placeholder="Street / Area / Transport Nagar" className="col-span-2" />
      <FormInput id="city" label="City" value={form.city || ''} onChange={(e) => setField('city', e.target.value)} error={errors.city} placeholder="e.g. Delhi" />
      <FormSelect id="state" label="State" value={form.state || ''} onChange={(e) => setField('state', e.target.value)} options={stateOptions} placeholder="Select state" />
      <FormSelect id="status" label="Status" value={form.status} onChange={(e) => setField('status', e.target.value)} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} className="col-span-2" />
      <FormTextarea id="notes" label="Notes" value={form.notes || ''} onChange={(e) => setField('notes', e.target.value)} placeholder="Specialized routes, vehicle types, fleet size, etc." className="col-span-2" rows={3} />

      {/* Service Capability Routes */}
      <div className="col-span-2 border-t border-slate-100 pt-3">
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <Route className="w-3.5 h-3.5 text-navy-600" />
            Service Routes (Corridors)
          </label>
          <span className="text-[11px] text-slate-400">
            {Array.isArray(form.routes) ? form.routes.length : 0} configured
          </span>
        </div>
        <p className="text-[11px] text-slate-500 mb-2.5">
          Corridors where this broker operates. Matched during Route Enquiry.
        </p>

        <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center">
          <input
            type="text"
            placeholder="From city (e.g. Delhi)"
            value={routeFrom}
            onChange={(e) => {
              setRouteFrom(e.target.value);
              if (routeError) setRouteError('');
            }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddRoute(); } }}
            className="flex-1 input-field text-xs py-2 px-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-navy-600 w-full"
          />
          <span className="text-slate-400 font-bold hidden sm:inline">→</span>
          <input
            type="text"
            placeholder="To city (e.g. Mumbai)"
            value={routeTo}
            onChange={(e) => {
              setRouteTo(e.target.value);
              if (routeError) setRouteError('');
            }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddRoute(); } }}
            className="flex-1 input-field text-xs py-2 px-3 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-navy-600 w-full"
          />
          <button
            type="button"
            onClick={handleAddRoute}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-navy-600 rounded-lg hover:bg-navy-700 transition-colors flex items-center gap-1 flex-shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> Add Route
          </button>
        </div>

        {routeError && (
          <p className="text-xs text-rose-600 mt-1.5 flex items-center gap-1 font-medium">
            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
            {routeError}
          </p>
        )}
        {errors.routes && (
          <p className="text-xs text-rose-600 mt-1.5 font-medium">{errors.routes}</p>
        )}

        {Array.isArray(form.routes) && form.routes.length > 0 ? (
          <div className="flex flex-wrap gap-2 mt-3">
            {form.routes.map((r, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-navy-800 bg-navy-50 border border-navy-200 px-2.5 py-1 rounded-lg"
              >
                <Route className="w-3 h-3 text-navy-600" />
                <span>{r.from} → {r.to}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveRoute(idx)}
                  className="text-slate-400 hover:text-rose-600 ml-1 transition-colors"
                  title="Remove route"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-400 italic mt-2">No service routes added yet.</p>
        )}
      </div>
    </div>
  );
}

function DetailGrid({ label, value }) {
  return (
    <div className="flex gap-3">
      <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider w-28 flex-shrink-0 pt-0.5">{label}</span>
      <span className="text-sm font-medium text-slate-700 break-words">{value}</span>
    </div>
  );
}

function SectionHeading({ icon, title }) {
  return (
    <h4 className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider border-b border-slate-100 pb-2">
      <span className="text-navy-600">{icon}</span>{title}
    </h4>
  );
}

function FleetCapabilitySummary({ vehicles = [], summary = null }) {
  const totalQty = summary?.totalQuantity ?? vehicles.reduce((sum, v) => sum + (v.totalQuantity || v.quantity || 0), 0);
  const availQty = summary?.availableQuantity ?? vehicles.reduce((sum, v) => sum + (v.availableQuantity || (v.status === 'available' ? v.quantity : 0) || 0), 0);
  const weightRange = summary?.capacityRange || '—';

  return (
    <div className="grid grid-cols-3 gap-3">
      <MiniMetric label="Total Listed Qty" value={totalQty} />
      <MiniMetric label="Available Qty" value={availQty} highlight={availQty > 0} />
      <MiniMetric label="Weight Range" value={weightRange} />
      {summary?.types && summary.types.length > 0 && (
        <div className="col-span-3 bg-slate-50 rounded-lg px-3 py-2">
          <p className="text-[10px] font-medium text-slate-400 uppercase mb-1">Vehicle Types</p>
          <div className="flex flex-wrap gap-1.5">
            {summary.types.map((t) => (
              <span key={t} className="inline-flex items-center text-[11px] font-medium text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                {t}
              </span>
            ))}
          </div>
        </div>
      )}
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

function SupportedRoutesSection({ broker = null, summary = null }) {
  const routes = Array.isArray(broker?.routes) ? broker.routes : [];

  if (routes.length === 0) return <p className="text-xs text-slate-400 italic py-2">No routes recorded.</p>;

  const fleetByRoute = summary?.fleetByRoute ?? broker?.vehicleSummary?.fleetByRoute ?? [];

  return (
    <div className="border border-slate-200 rounded-lg overflow-hidden">
      <div className="p-3 bg-slate-50 divide-y divide-slate-100 text-xs">
        {routes.map((r, idx) => {
          const rFleet = summarizeRouteFleet(fleetByRoute, r);

          return (
            <div key={idx} className="py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-medium text-slate-700">
                <MapPin className="w-3.5 h-3.5 text-navy-500 flex-shrink-0" />
                <span>{typeof r === 'object' ? `${r.from} → ${r.to}` : r}</span>
              </div>
              {rFleet ? (
                <div className="text-[11px] text-slate-600 font-medium">
                  <span className={rFleet.availableQuantity > 0 ? 'text-emerald-700 font-bold' : 'text-slate-500'}>
                    {rFleet.availableQuantity} avail
                  </span>
                  <span className="text-slate-400 mx-1">/</span>
                  <span>{rFleet.totalQuantity} total</span>
                  {rFleet.vehicleTypes?.length > 0 && (
                    <span className="ml-1 text-[10px] text-slate-400">({rFleet.vehicleTypes.join(', ')})</span>
                  )}
                </div>
              ) : (
                <span className="text-[10px] text-slate-400 italic">No vehicles</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function VehicleRecordsTable({ vehicles = [] }) {
  if (vehicles.length === 0) return <p className="text-xs text-slate-400 italic py-2">No vehicle records linked to this broker.</p>;

  return (
    <div className="border border-slate-200 rounded-lg overflow-hidden">
      <table className="w-full text-xs">
        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
          <tr>
            <th className="py-2 px-3 text-left">Routes Served</th>
            <th className="py-2 px-3 text-left">Type</th>
            <th className="py-2 px-3 text-left">Capacity</th>
            <th className="py-2 px-3 text-center">Total Qty</th>
            <th className="py-2 px-3 text-center">Available</th>
            <th className="py-2 px-3 text-left">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {vehicles.map((v) => {
            const vType = v.vehicle_type || v.vehicleType || '—';
            const cap = v.weight_capacity || v.capacityTons || '—';
            const total = v.quantity || v.totalQuantity || 0;
            const avail = v.available_quantity ?? v.availableQuantity ?? 0;
            const status = v.availabilityStatus || v.status || 'Available';
            const servesAll = v.servesAllRoutes !== false && v.serves_all_routes !== false;
            const specificRoutes = v.routes || [];

            return (
              <tr key={v.id || v._id}>
                <td className="py-2 px-3 text-slate-700">
                  {servesAll ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                      All broker routes
                    </span>
                  ) : specificRoutes.length > 0 ? (
                    <div className="flex items-center gap-1 font-medium text-slate-700 truncate max-w-[170px]" title={specificRoutes.map(r => `${r.from} → ${r.to}`).join(', ')}>
                      <span>{specificRoutes[0].from} → {specificRoutes[0].to}</span>
                      {specificRoutes.length > 1 && (
                        <span className="inline-block text-[10px] text-navy-600 bg-navy-50 border border-navy-200 px-1.5 py-0.2 rounded font-semibold whitespace-nowrap">
                          +{specificRoutes.length - 1}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-amber-600 italic text-[11px]">Unassigned (0 routes)</span>
                  )}
                </td>
                <td className="py-2 px-3 text-slate-600">{vType}</td>
                <td className="py-2 px-3 text-slate-600">{cap}T</td>
                <td className="py-2 px-3 text-center font-semibold text-slate-700">{total}</td>
                <td className="py-2 px-3 text-center font-semibold text-emerald-600">{avail}</td>
                <td className="py-2 px-3"><StatusBadge status={status} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
