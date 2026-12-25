import React, { useState, useContext, useMemo, useEffect, useRef, useCallback, useId } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Plus, Eye, Pencil, Users, Truck, MapPin, MessageCircle,
  Weight, ChevronDown, ChevronUp, Power, AlertTriangle,
  Building2, Phone, FileText, Route, Filter, X, RotateCcw,
  MoreVertical, Archive, Loader2, Trash2, PhoneCall,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import { PrimaryButton, SecondaryButton, DangerButton } from '../components/Buttons';
import { SearchInput, FilterDropdown } from '../components/SearchFilter';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import CityAutocomplete from '../components/CityAutocomplete';
import { FormInput, FormSelect, FormTextarea } from '../components/FormFields';
import { ToastContext } from '../layouts/AppLayout';
import { useAuth } from '../context/AuthContext';
import usePullToRefresh from '../hooks/usePullToRefresh';
import { brokerService } from '../services/brokerService';
import { vehicleService } from '../services/vehicleService';
import {
  brokerRoutesForForm, canonicalCityName, createBrokerRoute, isCapabilityConfigured,
  removeBrokerCapability, removeQuickBrokerRoute, routeCapabilityLabel, ROUTE_CAPACITY_UNITS,
  ROUTE_VEHICLE_TYPES, routeHasConfiguredCapabilities, serializeBrokerRoutes, suggestDestinationState,
  updateQuickBrokerRoute, updateRouteCapability, upsertQuickBrokerRoute, upsertRouteCapability,
  validateBrokerRoutes,
} from '../utils/brokerRoutes.mjs';
import { openWhatsApp as launchWhatsApp } from '../services/platform.mjs';
import { getWhatsAppEnquiryUrl } from '../utils/routeEnquiry.mjs';
import { driverTelUri } from '../utils/driverPhone.mjs';
import { summarizeRouteFleet } from '../utils/routeFleet.mjs';
import { brokerPayload } from '../utils/brokerPayload.mjs';
import { BROKER_FORM_SECTIONS, firstInvalidBrokerSection, brokerErrorSection } from '../utils/brokerFormSections.mjs';
import './BrokerForm.css';
import {
  INDIAN_STATES, INDIAN_CITIES, VEHICLE_TYPES,
} from '../data/sampleData';

const STATE_OPTIONS = INDIAN_STATES.map((s) => ({ value: s, label: s }));
const CITY_FORM_OPTIONS = INDIAN_CITIES.map((c) => ({ value: c, label: c }));
const VEHICLE_TYPE_FORM_OPTIONS = VEHICLE_TYPES.map((t) => ({ value: t, label: t }));
const ROUTE_VEHICLE_OPTIONS = ROUTE_VEHICLE_TYPES.map((value) => ({ value, label: value }));
const ROUTE_UNIT_OPTIONS = ROUTE_CAPACITY_UNITS.map((value) => ({ value, label: value }));

const EMPTY_FORM = {
  company_name: '', contact_person: '', mobile: '', alt_mobile: '',
  address: '', city: '', state: '', gst_number: '', notes: '', status: 'active',
  routes: [], vehicleCapabilities: [],
};

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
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
  const { accountType, user, hasSectionWriteAccess = () => false } = useAuth();
  const isEmployee = accountType === 'employee';
  const isAdmin = accountType === 'admin';
  const canManageBrokers = isAdmin || (isEmployee && (user?.canManageBrokers === true || hasSectionWriteAccess('broker_management')));

  // â”€â”€ Server-side Broker Data State â”€â”€
  const [brokers, setBrokers] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refreshBrokers = () => setRefreshVersion(version => version + 1);
  const resultsStart = useRef(null);
  const [submitting, setSubmitting] = useState(false);
  const brokerSaveInFlight = useRef(false);
  const capabilityDraftRef = useRef(false);
  const permanentDeleteInFlight = useRef(false);
  const [apiError, setApiError] = useState(null);
  const [archivedConflictId, setArchivedConflictId] = useState(null);

  // â”€â”€ Global Stats State â”€â”€
  const [stats, setStats] = useState(null);

  // â”€â”€ Search & Filter States (Debounced 300ms for search) â”€â”€
  const [searchParams, setSearchParams] = useSearchParams();
  const profileId = searchParams.get('profile');
  const addRequested = searchParams.get('add') === '1';
  const initialQuery = searchParams.get('q') || '';
  const [search, setSearch] = useState(initialQuery);
  const [debouncedSearch, setDebouncedSearch] = useState(initialQuery);
  const [filterCity, setFilterCity] = useState('All');
  const [filterState, setFilterState] = useState('All');
  const [filterVehicleType, setFilterVehicleType] = useState('All');
  const [filterFrom, setFilterFrom] = useState('All');
  const [filterTo, setFilterTo] = useState('All');
  const [routeDraft, setRouteDraft] = useState({ from: '', to: '' });
  const [filterBrokerStatus, setFilterBrokerStatus] = useState('All');
  const [showArchived, setShowArchived] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const loading = fetching || search !== debouncedSearch;

  // â”€â”€ Modals State â”€â”€
  const [addModal, setAddModal]               = useState(false);
  const [editModal, setEditModal]             = useState(false);
  const [viewModal, setViewModal]             = useState(false);
  const [archiveModal, setArchiveModal]       = useState(false);
  const [permanentDeleteTarget, setPermanentDeleteTarget] = useState(null);
  const [permanentDeleteStep, setPermanentDeleteStep] = useState(1);
  const [permanentDeleteConfirmation, setPermanentDeleteConfirmation] = useState('');
  const [permanentDeleteError, setPermanentDeleteError] = useState('');
  const [addVehicleModal, setAddVehicleModal] = useState(false);

  const [selected, setSelected]               = useState(null);
  const [selectedVehicles, setSelectedVehicles] = useState([]);
  const [selectedSummary, setSelectedSummary]   = useState(null);
  const [viewLoading, setViewLoading]         = useState(false);
  const profileRequestId = useRef(0);

  const [form, setForm]                       = useState(EMPTY_FORM);
  const [vehicleForm, setVehicleForm]         = useState({ weight_capacity: '15', vehicle_type: 'Open Body' });
  const [errors, setErrors]                   = useState({});
  const [vehicleErrors, setVehicleErrors]     = useState({});

  // â”€â”€ Debounce Search Query 300ms â”€â”€
  useEffect(() => {
    if (search === debouncedSearch) return;
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search, debouncedSearch]);

  // â”€â”€ Sync Quick Search URL Query Parameter â”€â”€
  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null && q !== search) {
      setSearch(q);
      setDebouncedSearch(q);
      setPage(1);
    }
  }, [searchParams]);

  // â”€â”€ Fetch Broker Stats â”€â”€
  useEffect(() => {
    let active = true;
    brokerService.stats().then(data => {
      if (active) setStats(data);
    }).catch(() => {});
    return () => { active = false; };
  }, [refreshVersion]);

  useEffect(() => {
    if (search !== debouncedSearch) return;
    let active = true;
    setFetching(true);
    setError(null);
    brokerService.list({
        page,
        limit: 12,
        q: debouncedSearch.trim() || undefined,
        city: filterCity,
        state: filterState,
        vehicleType: filterVehicleType,
        from: filterFrom,
        to: filterTo,
        status: filterBrokerStatus,
        archived: showArchived ? 'true' : 'false',
    }).then(data => {
      if (!active) return;
      const pages = data?.pages || 1;
      if (page > pages) {
        setPage(pages);
        return;
      }
      setBrokers(data?.brokers || []);
      setTotalCount(data?.total || 0);
      setTotalPages(pages);
    }).catch(err => {
      if (active) setError(err.message || 'Server unreachable. Please check backend connection.');
    }).finally(() => {
      if (active) setFetching(false);
    });
    return () => { active = false; };
  }, [
    page,
    search,
    debouncedSearch,
    filterCity,
    filterState,
    filterVehicleType,
    filterFrom,
    filterTo,
    filterBrokerStatus,
    showArchived,
    refreshVersion,
  ]);
  const pullToRefresh = usePullToRefresh(refreshBrokers, loading || addModal || editModal || viewModal || archiveModal || addVehicleModal);

  // â”€â”€ Dynamic Options â”€â”€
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
    if (filterFrom !== 'All') count++;
    if (filterTo !== 'All') count++;
    if (filterBrokerStatus !== 'All') count++;
    if (showArchived) count++;
    return count;
  }, [search, filterCity, filterState, filterVehicleType, filterFrom, filterTo, filterBrokerStatus, showArchived]);

  function clearAllFilters() {
    setSearch('');
    setDebouncedSearch('');
    setFilterCity('All');
    setFilterState('All');
    setFilterVehicleType('All');
    clearRouteFilter();
    setFilterAvailability('All');
    setFilterBrokerStatus('All');
    setShowArchived(false);
    setPage(1);
  }

  function clearRouteFilter() {
    setRouteDraft({ from: '', to: '' });
    setFilterFrom('All');
    setFilterTo('All');
    setPage(1);
  }

  // â”€â”€ Form Validation (Client-Side) â”€â”€
  function validate(f) {
    const e = {};
    if (!f.company_name?.trim()) e.company_name = 'Required';
    if (!f.contact_person?.trim()) e.contact_person = 'Required';
    if (!f.mobile?.trim()) e.mobile = 'Required';
    else if (!/^[6-9]\d{9}$/.test(f.mobile.trim())) e.mobile = 'Enter valid 10-digit Indian mobile';
    return { ...e, ...validateBrokerRoutes(f.routes) };
  }
  const setField = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (k === 'vehicleCapabilities' && errors.vehicleCapabilities) {
      setErrors((current) => ({ ...current, vehicleCapabilities: undefined }));
    }
    if (k === 'routes') {
      setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith('route-') && key !== 'routes')));
    }
  };

  // â”€â”€ Open Modals â”€â”€
  const openAdd = useCallback(() => {
    setForm(EMPTY_FORM);
    setErrors({});
    setApiError(null);
    setArchivedConflictId(null);
    setAddModal(true);
  }, []);

  useEffect(() => {
    if (!addRequested) return;
    openAdd();
    const params = new URLSearchParams(searchParams);
    params.delete('add');
    setSearchParams(params, { replace: true });
  }, [addRequested, openAdd, searchParams, setSearchParams]);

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
      routes: brokerRoutesForForm(broker.routes),
      vehicleCapabilities: (broker.vehicleCapabilities ?? []).map(({ vehicleType, capacityTons }, index) => ({
        vehicleType, capacityTons: String(capacityTons), rowId: `saved-${index}`,
      })),
    });
    setErrors({});
    setApiError(null);
    setArchivedConflictId(null);
    setEditModal(true);
  }

  const openView = useCallback(async (broker) => {
    const requestId = ++profileRequestId.current;
    setSelected(broker.companyName || broker.company_name ? broker : null);
    setSelectedVehicles([]);
    setSelectedSummary(broker.vehicleSummary || null);
    setViewLoading(true);
    setViewModal(true);

    try {
      const data = await brokerService.getById(broker.id || broker._id);
      if (requestId !== profileRequestId.current) return;
      if (data?.broker) setSelected(data.broker);
      if (data?.broker?.vehicleCapabilities) {
        setSelectedVehicles(data.broker.vehicleCapabilities.map((capability, index) => ({
          ...capability,
          id: capability.id || `capability-${index}`,
        })));
      }
      if (data?.summary) setSelectedSummary(data.summary);
    } catch (err) {
      if (requestId === profileRequestId.current) showToast(err.message || 'Failed to load full profile', 'error');
    } finally {
      if (requestId === profileRequestId.current) setViewLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (profileId) openView({ id: profileId });
  }, [profileId, openView]);

  function closeView() {
    profileRequestId.current += 1;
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

  // â”€â”€ Create & Update Handlers â”€â”€
  async function handleAdd() {
    if (submitting || brokerSaveInFlight.current) return;
    const e = validate(form);
    if (capabilityDraftRef.current && !e.vehicleCapabilities) {
      e.vehicleCapabilities = 'You have an unfinished vehicle capability draft. Click Add Capability or Update Capability, or clear the fields before saving.';
    }
    if (Object.keys(e).length) {
      setErrors(e);
      setApiError('Please correct the highlighted broker details before saving.');
      return;
    }

    brokerSaveInFlight.current = true;
    setSubmitting(true);
    setApiError(null);
    setArchivedConflictId(null);

    try {
      await brokerService.create(brokerPayload({ ...form, routes: serializeBrokerRoutes(form.routes) }, [], accountType));
      setAddModal(false);
      showToast('Broker added successfully!', 'success');
      if (page !== 1) setPage(1);
      refreshBrokers();
    } catch (err) {
      if (err.data?.error?.details?.archivedBrokerId) {
        setArchivedConflictId(err.data.error.details.archivedBrokerId);
      }
      if (err.data?.error?.details && typeof err.data.error.details === 'object' && !err.data.error.details.archivedBrokerId) {
        setErrors(err.data.error.details);
      }
      setApiError(err.data?.error?.details?.archivedBrokerId
        ? err.message
        : formatApiErrorMessage(err, 'Failed to save broker'));
    } finally {
      brokerSaveInFlight.current = false;
      setSubmitting(false);
    }
  }

  async function handleEdit() {
    if (submitting || brokerSaveInFlight.current) return;
    const e = validate(form);
    if (capabilityDraftRef.current && !e.vehicleCapabilities) {
      e.vehicleCapabilities = 'You have an unfinished vehicle capability draft. Click Add Capability or Update Capability, or clear the fields before saving.';
    }
    if (Object.keys(e).length) { setErrors(e); return; }

    brokerSaveInFlight.current = true;
    setSubmitting(true);
    setApiError(null);
    setArchivedConflictId(null);

    try {
      await brokerService.update(selected.id || selected._id, brokerPayload({ ...form, routes: serializeBrokerRoutes(form.routes) }, selected.vehicleCapabilities ?? [], accountType));
      setEditModal(false);
      showToast('Broker updated successfully!', 'success');
      refreshBrokers();
    } catch (err) {
      if (err.data?.error?.details?.archivedBrokerId) {
        setArchivedConflictId(err.data.error.details.archivedBrokerId);
      }
      if (err.data?.error?.details && typeof err.data.error.details === 'object' && !err.data.error.details.archivedBrokerId) {
        setErrors(err.data.error.details);
      }
      setApiError(err.message || 'Failed to update broker');
      if (err.status === 403) refreshBrokers();
    } finally {
      brokerSaveInFlight.current = false;
      setSubmitting(false);
    }
  }

  // â”€â”€ Archive & Restore Handlers â”€â”€
  async function handleArchive() {
    if (!selected) return;
    setSubmitting(true);
    try {
      await brokerService.archive(selected.id || selected._id);
      setArchiveModal(false);
      showToast(`${selected.company_name} archived`, 'info');
      refreshBrokers();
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
      refreshBrokers();
    } catch (err) {
      showToast(err.message || 'Failed to restore broker', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  function requestPermanentDelete(broker) {
    if (!isAdmin) return;
    setPermanentDeleteTarget(broker);
    setPermanentDeleteStep(1);
    setPermanentDeleteConfirmation('');
    setPermanentDeleteError('');
  }

  function closePermanentDelete() {
    if (submitting || permanentDeleteInFlight.current) return;
    setPermanentDeleteTarget(null);
    setPermanentDeleteStep(1);
    setPermanentDeleteConfirmation('');
    setPermanentDeleteError('');
  }

  function continuePermanentDelete() {
    if (!isAdmin || !permanentDeleteTarget || submitting || permanentDeleteInFlight.current) return;
    setPermanentDeleteConfirmation('');
    setPermanentDeleteError('');
    setPermanentDeleteStep(2);
  }

  async function handlePermanentDelete() {
    if (!isAdmin || !permanentDeleteTarget || permanentDeleteStep !== 2 || permanentDeleteConfirmation !== 'DELETE' || submitting || permanentDeleteInFlight.current) return;
    const id = permanentDeleteTarget.id || permanentDeleteTarget._id;
    permanentDeleteInFlight.current = true;
    setSubmitting(true);
    setPermanentDeleteError('');
    try {
      await brokerService.permanentlyDelete(id, { force: true });
      if ((selected?.id || selected?._id) === id) closeView();
      setPermanentDeleteTarget(null);
      setPermanentDeleteStep(1);
      setPermanentDeleteConfirmation('');
      showToast('Broker permanently deleted', 'success');
      refreshBrokers();
    } catch (err) {
      const dependencies = err.data?.error?.details?.dependencies;
      if (Array.isArray(dependencies) && dependencies.length) {
        const summary = dependencies.map((item) => `${item.count} ${item.type}`).join(', ');
        setPermanentDeleteError(`${err.data?.error?.message || 'Permanent deletion blocked.'} Linked records: ${summary}.`);
      } else {
        setPermanentDeleteError(err.data?.error?.message || err.message || 'Failed to permanently delete Broker.');
      }
    } finally {
      permanentDeleteInFlight.current = false;
      setSubmitting(false);
    }
  }

  // â”€â”€ Activate / Deactivate Status â”€â”€
  async function toggleStatus(broker) {
    const nextStatus = broker.status === 'active' ? 'inactive' : 'active';
    try {
      await brokerService.setStatus(broker.id || broker._id, nextStatus);
      showToast(`${broker.company_name} marked ${nextStatus}`, 'success');
      refreshBrokers();
    } catch (err) {
      showToast(err.message || 'Failed to update status', 'error');
      if (err.status === 403) refreshBrokers();
    }
  }

  // â”€â”€ WhatsApp Contact â”€â”€
  async function openWhatsApp(broker) {
    const message =
      `Hello ${broker.contact_person || 'Sir'} ji (${broker.company_name}),\n\n` +
      `This is from Veer Hanuman Express Transport.\n` +
      `We would like to check your current vehicle availability.\n\n` +
      `Please share updated status.\n\nRegards,\nVeer Hanuman Express`;
    try {
      await launchWhatsApp(getWhatsAppEnquiryUrl(broker.mobile, message));
    } catch (err) {
      showToast(err.message || 'Could not open WhatsApp.', 'error');
    }
  }

  // â”€â”€ Connected Vehicle Management for Broker â”€â”€
  function openAddVehicleForBroker(broker) {
    setSelected(broker);
    setVehicleForm({
      weight_capacity: '15',
      vehicle_type: 'Open Body',
      notes: '',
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

    if (Object.keys(errs).length) { setVehicleErrors(errs); return; }

    setSubmitting(true);
    try {
      const brokerId = selected.id || selected._id;
      await vehicleService.create({
        broker: brokerId,
        vehicleType: vehicleForm.vehicle_type,
        capacityTons: capNum,
      });

      setAddVehicleModal(false);
      showToast(`Vehicle capability added for ${selected.company_name || selected.companyName}!`, 'success');
      refreshBrokers();

      // If 360 profile modal is open for this broker, refresh its vehicles and summary
      if (viewModal && (selected.id || selected._id) === brokerId) {
        openView(selected);
      }
    } catch (err) {
      if (err.data?.error?.details && typeof err.data.error.details === 'object') {
        setVehicleErrors(err.data.error.details);
      }
      showToast(formatApiErrorMessage(err, 'Failed to save vehicle entry'), 'error');
      if (err.status === 403) refreshBrokers();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div {...pullToRefresh}>
      <PageHeader
        title="Broker Management"
        subtitle="Manage transport partners and their supported routes"
        actions={
          <>
            <PrimaryButton onClick={openAdd}>
              <Plus className="w-4 h-4" /> Add New Broker
            </PrimaryButton>
            <SecondaryButton onClick={refreshBrokers} disabled={loading}>
              <RotateCcw className="w-4 h-4" aria-hidden="true" /> Refresh
            </SecondaryButton>
          </>
        }
      />

      {/* â”€â”€ Online Error Banner with Retry â”€â”€ */}
      {!loading && error && (
        <div role="alert" className="mobile-wrap mb-5 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between text-xs text-red-700 shadow-sm">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <span className="font-medium">Failed to load brokers: {error}</span>
          </div>
          <button
            onClick={refreshBrokers}
            className="flex items-center gap-1.5 px-3 py-1 bg-red-100 hover:bg-red-200 text-red-800 rounded-lg font-semibold transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {/* â”€â”€ Overview Stats â”€â”€ */}
      <div className="grid grid-cols-1 min-[640px]:grid-cols-2 desktop:grid-cols-3 gap-2 desktop:gap-4 mb-5">
        <StatCard
          title="Total Brokers"
          value={stats?.totalBrokers ?? '—'}
          subtitle="Registered partners"
          icon={<Users className="w-5 h-5" />}
          color="navy"
        />
        <StatCard
          title="Active Brokers"
          value={stats?.activeBrokers ?? '—'}
          subtitle="Currently active"
          icon={<Users className="w-5 h-5" />}
          color="green"
        />
        <StatCard
          title="Supported Routes"
          value={stats?.activeRoutesCount ?? '—'}
          subtitle="Active corridors"
          icon={<Route className="w-5 h-5" />}
          color="purple"
        />
      </div>

      {/* â”€â”€ Search & Filter Toolbar â”€â”€ */}
      <div className="card p-4 mb-5 space-y-3">
        <div className="broker-toolbar flex items-center gap-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search by broker name, company, mobile, GSTIN..."
            className="broker-search flex-1"
          />

          {/* Archived Toggle */}
          {!isEmployee && <button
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
          </button>}

          {/* Filters Collapsible */}
          <button
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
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

          {!loading && !error && (
            <span className="text-sm font-medium text-slate-500 flex-shrink-0 ml-auto">
              Showing <strong className="text-slate-800">{brokers.length}</strong> of {totalCount} brokers
            </span>
          )}
        </div>

        {/* â”€â”€ Filter Dropdowns (Collapsible) â”€â”€ */}
        {showFilters && (
          <div className="pt-3 border-t border-slate-100 grid grid-cols-2 desktop:grid-cols-4 gap-3">
            <div>
              <label htmlFor="filter-city" className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">City</label>
              <FilterDropdown id="filter-city" value={filterCity} onChange={(v) => { setFilterCity(v); setPage(1); }} options={cityOptions} className="w-full" />
            </div>
            <div>
              <label htmlFor="filter-state" className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">State</label>
              <FilterDropdown id="filter-state" value={filterState} onChange={(v) => { setFilterState(v); setPage(1); }} options={stateFilterOptions} className="w-full" />
            </div>
            <div>
              <label htmlFor="filter-vehicle" className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">Vehicle Type</label>
              <FilterDropdown id="filter-vehicle" value={filterVehicleType} onChange={(v) => { setFilterVehicleType(v); setPage(1); }} options={vehicleTypeFilterOptions} className="w-full" />
            </div>
            <div>
              <label htmlFor="filter-status" className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1 block">Broker Status</label>
              <FilterDropdown id="filter-status" value={filterBrokerStatus} onChange={(v) => { setFilterBrokerStatus(v); setPage(1); }} options={brokerStatusFilterOptions} className="w-full" />
            </div>
            <form
              className="col-span-2 grid grid-cols-1 min-[480px]:grid-cols-2 gap-3"
              onSubmit={event => {
                event.preventDefault();
                setFilterFrom(routeDraft.from.trim() || 'All');
                setFilterTo(routeDraft.to.trim() || 'All');
                setPage(1);
              }}
            >
              <CityAutocomplete id="filter-from" label="Route Origin" value={routeDraft.from}
                onChange={from => setRouteDraft(draft => ({ ...draft, from }))} />
              <CityAutocomplete id="filter-to" label="Route Destination" value={routeDraft.to}
                onChange={to => setRouteDraft(draft => ({ ...draft, to }))} />
              <div className="col-span-full">
                <SecondaryButton type="submit">Apply Route Filter</SecondaryButton>
              </div>
            </form>
            <div className="flex items-end">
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

        {/* â”€â”€ Active Filter Badges â”€â”€ */}
        {activeFilterCount > 0 && (
          <div className="filter-chips flex flex-wrap items-center gap-1.5 pt-1">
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
            {filterBrokerStatus !== 'All' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                Status: {filterBrokerStatus === 'active' ? 'Active' : 'Inactive'}
                <button onClick={() => { setFilterBrokerStatus('All'); setPage(1); }}><X className="w-3 h-3 hover:text-slate-900" /></button>
              </span>
            )}
            {(filterFrom !== 'All' || filterTo !== 'All') && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                Route: {filterFrom === 'All' ? 'Any origin' : filterFrom} → {filterTo === 'All' ? 'Any destination' : filterTo}
                <button aria-label="Clear route filter" onClick={clearRouteFilter}>
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}
            <button onClick={clearAllFilters} className="text-[11px] text-navy-600 hover:underline font-semibold ml-1">
              Clear all
            </button>
          </div>
        )}
      </div>

      <div ref={resultsStart} aria-busy={loading}>
      {loading ? (
        <p role="status" className="flex items-center gap-2 py-3 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Loading brokers…
        </p>
      ) : error ? null : brokers.length === 0 ? (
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
          <div className="grid grid-cols-1 min-[700px]:grid-cols-2 desktop:grid-cols-3 gap-4 desktop:gap-5">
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
                onPermanentDelete={() => requestPermanentDelete(b)}
                onRestore={() => handleRestore(b.id || b._id)}
                onToggleStatus={() => toggleStatus(b)}
                onWhatsApp={() => openWhatsApp(b)}
                isEmployee={isEmployee}
                isAdmin={isAdmin}
                canManageBrokers={canManageBrokers}
              />
            ))}
          </div>

          {/* â”€â”€ Server-Side Pagination Controls â”€â”€ */}
          {totalPages > 1 && (
            <div className="mobile-wrap flex items-center justify-between pt-4 mt-6 border-t border-slate-200 text-xs">
              <span className="text-slate-500 font-medium">
                Page <strong className="text-slate-800">{page}</strong> of <strong className="text-slate-800">{totalPages}</strong> ({totalCount} total)
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1 || loading}
                  onClick={() => {
                    setPage(page - 1);
                    resultsStart.current?.scrollIntoView({ block: 'start' });
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium transition-colors"
                >
                  Previous
                </button>
                <button
                  disabled={page >= totalPages || loading}
                  onClick={() => {
                    setPage(page + 1);
                    resultsStart.current?.scrollIntoView({ block: 'start' });
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
      </div>

      {/* â”€â”€ Add Modal â”€â”€ */}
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
        <BrokerForm form={form} setField={setField} errors={errors} stateOptions={STATE_OPTIONS} canSetStatus={!isEmployee} capabilityDraftRef={capabilityDraftRef} />
        <div className="broker-editor-actions modal-actions flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton disabled={submitting} onClick={() => setAddModal(false)}>Cancel</SecondaryButton>
          <PrimaryButton disabled={submitting} onClick={handleAdd}>
            {submitting ? 'Saving...' : 'Save Broker'}
          </PrimaryButton>
        </div>
      </Modal>

      {/* â”€â”€ Edit Modal â”€â”€ */}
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
        <BrokerForm form={form} setField={setField} errors={errors} stateOptions={STATE_OPTIONS} canSetStatus={!isEmployee} capabilityDraftRef={capabilityDraftRef} />
        <div className="broker-editor-actions modal-actions flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton disabled={submitting} onClick={() => setEditModal(false)}>Cancel</SecondaryButton>
          <PrimaryButton disabled={submitting} onClick={handleEdit}>
            {submitting ? 'Saving...' : 'Save Broker'}
          </PrimaryButton>
        </div>
      </Modal>

      {/* â”€â”€ Archive Confirmation Modal â”€â”€ */}
      <Modal isOpen={archiveModal} onClose={() => { if (!submitting) setArchiveModal(false); }} title="Archive Broker" size="sm">
        {selected && (
          <div className="mobile-pad p-6 space-y-4">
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

      <Modal isOpen={isAdmin && Boolean(permanentDeleteTarget) && permanentDeleteStep === 1} onClose={closePermanentDelete} title="Permanently Delete Broker?" size="sm">
        {isAdmin && permanentDeleteTarget && permanentDeleteStep === 1 && <div className="p-6 space-y-4">
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            <p>The Broker master record will be permanently removed. This action cannot be undone.</p>
            <p className="mt-2">Historical Loads and other business records will not be deleted. They may continue to show their stored Broker snapshot information.</p>
          </div>
          <div className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700"><p><strong>Broker:</strong> {permanentDeleteTarget.name || permanentDeleteTarget.broker_name || permanentDeleteTarget.brokerName || '—'}</p><p><strong>Company:</strong> {permanentDeleteTarget.company_name || permanentDeleteTarget.companyName || '—'}</p></div>
          <div className="flex justify-end gap-2"><SecondaryButton disabled={submitting} onClick={closePermanentDelete}>Cancel</SecondaryButton><DangerButton disabled={submitting} onClick={continuePermanentDelete}>Continue</DangerButton></div>
        </div>}
      </Modal>

      <Modal isOpen={isAdmin && Boolean(permanentDeleteTarget) && permanentDeleteStep === 2} onClose={closePermanentDelete} title="Verify Permanent Deletion" size="sm">
        {isAdmin && permanentDeleteTarget && permanentDeleteStep === 2 && <div className="p-6 space-y-4">
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><p>You are deleting this Broker master record. Historical business records will remain.</p><p className="mt-2"><strong>{permanentDeleteTarget.name || permanentDeleteTarget.broker_name || permanentDeleteTarget.brokerName || '—'}</strong> · {permanentDeleteTarget.company_name || permanentDeleteTarget.companyName || '—'}</p></div>
          {permanentDeleteError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{permanentDeleteError}</p>}
          <label className="block text-sm font-medium text-slate-700">Type DELETE to confirm
            <input aria-label="Type DELETE to confirm Broker deletion" value={permanentDeleteConfirmation} onChange={(event) => setPermanentDeleteConfirmation(event.target.value)} className="form-input mt-1" autoComplete="off" />
          </label>
          <div className="flex justify-end gap-2"><SecondaryButton disabled={submitting} onClick={closePermanentDelete}>Cancel</SecondaryButton><DangerButton disabled={submitting || permanentDeleteConfirmation !== 'DELETE'} onClick={handlePermanentDelete}>Permanently Delete</DangerButton></div>
        </div>}
      </Modal>

      {/* â”€â”€ 360° Broker Profile Modal â”€â”€ */}
      <Modal isOpen={viewModal} onClose={closeView} title="Broker Profile — 360° View" size="xl">
        {viewLoading ? (
          <div className="p-16 flex flex-col items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-navy-600 mb-2" />
            <p className="text-xs text-slate-500 font-medium">Loading full profile...</p>
          </div>
        ) : selected ? (
          <div className="mobile-pad p-6 space-y-6">
            {/* A. Company Overview */}
            <SectionHeading icon={<Building2 className="w-4 h-4" />} title="Company Overview" />
            <div className="broker-profile-identity flex items-center gap-4 p-4 bg-slate-50 rounded-xl border border-slate-100">
              <div className={`w-14 h-14 rounded-xl flex items-center justify-center text-white font-bold text-xl flex-shrink-0 ${selected.status === 'active' ? 'bg-navy-600' : 'bg-slate-400'}`}>
                {(selected.company_name || selected.companyName || 'B').charAt(0)}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-bold text-slate-800 text-lg">{selected.company_name || selected.companyName}</h3>
                <p className="text-sm text-slate-500">{selected.contact_person || selected.contactPerson}</p>
              </div>
              <StatusBadge status={selected.status} />
            </div>
            <div className="grid grid-cols-2 desktop:grid-cols-3 gap-3 text-sm">
              <DetailGrid label="Broker Name" value={selected.contact_person || selected.contactPerson} />
              <DetailGrid label="Company Name" value={selected.company_name || selected.companyName} />
              <DetailGrid label="GSTIN" value={selected.gst_number || selected.gstin || '—'} />
              <DetailGrid label="Status" value={selected.status === 'active' ? 'Active' : 'Inactive'} />
              <DetailGrid label="Registered On" value={formatDate(selected.created_at || selected.createdAt)} />
            </div>

            {/* B. Contact Information */}
            <SectionHeading icon={<Phone className="w-4 h-4" />} title="Contact Information" />
            <div className="grid grid-cols-2 desktop:grid-cols-3 gap-3 text-sm">
              <DetailGrid label="Primary Mobile" value={selected.mobile} />
              <DetailGrid label="Alternate Mobile" value={selected.alt_mobile || selected.alternateMobile || '—'} />
              <DetailGrid label="City" value={selected.city || '—'} />
              <DetailGrid label="State" value={selected.state || '—'} />
              <div className="col-span-2"><DetailGrid label="Full Address" value={selected.address || '—'} /></div>
              <div className="col-span-full"><DetailGrid label="Notes" value={selected.notes || '—'} /></div>
            </div>

            {/* C. Supported Routes */}
            <SectionHeading icon={<Route className="w-4 h-4" />} title="Supported Routes" />
            <SupportedRoutesSection broker={selected} summary={selectedSummary} />

            {!(selected.routes || []).some((route) => routeCapabilityLabel(route)) && <>
              <SectionHeading icon={<Truck className="w-4 h-4" />} title="Legacy Vehicle Capability" />
              {selected.vehicleCapabilities?.length > 0 ? (
                <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {selected.vehicleCapabilities.map(({ vehicleType, capacityTons }) => (
                    <li key={`${vehicleType}:${capacityTons}`} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                      {vehicleType} <span className="font-semibold">{capacityTons} MT</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">No vehicle capabilities recorded.</p>
              )}
            </>}

            {/* D. Capability records */}
            {selectedVehicles.length > 0 && (
              <FleetCapabilitySummary vehicles={selectedVehicles} summary={selectedSummary} />
            )}
            <div className="mobile-wrap flex items-center justify-between border-b border-slate-100 pb-2">
              <SectionHeading icon={<FileText className="w-4 h-4" />} title={`Vehicle Capabilities (${selectedVehicles.length})`} />
              {canManageBrokers && <button
                onClick={() => openAddVehicleForBroker(selected)}
                disabled={isEmployee && selected.employeeUpdatesRemaining <= 0}
                className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-navy-600 rounded-lg hover:bg-navy-700 transition-colors shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" /> Add Capability
              </button>}
            </div>
            {isEmployee && user?.canManageBrokers === true && <p className="text-xs text-slate-600" role="status">
              Updates remaining: {selected.employeeUpdatesRemaining ?? '…'}
              {selected.employeeUpdatesRemaining <= 0 && <span className="ml-2 text-amber-700">You have used all 3 updates for this Broker.</span>}
            </p>}
            <VehicleRecordsTable vehicles={selectedVehicles} />
          </div>
        ) : null}
        <div className="modal-actions flex justify-between items-center px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <div className="mobile-wrap flex gap-2">
            {canManageBrokers && <button disabled={isEmployee && selected?.employeeUpdatesRemaining <= 0} onClick={() => { closeView(); if (selected) openEdit(selected); }} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 rounded-lg hover:bg-navy-50 hover:text-navy-700 transition-colors border border-slate-200">
              <Pencil className="w-3.5 h-3.5" /> Edit Broker
            </button>}
            {selected && (
              <>
                {driverTelUri(selected.mobile) && <a href={driverTelUri(selected.mobile)} aria-label={`Call ${selected.company_name || selected.companyName || selected.contact_person || selected.contactPerson || 'broker'}`} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-700 bg-white rounded-lg hover:bg-navy-50 transition-colors border border-navy-200">
                  <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" /> Call
                </a>}
                <button onClick={() => openWhatsApp(selected)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors shadow-sm">
                  <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                </button>
              </>
            )}
          </div>
          <SecondaryButton onClick={closeView}>Close</SecondaryButton>
        </div>
      </Modal>

      {/* â”€â”€ Add Vehicle for Broker Modal â”€â”€ */}
      <Modal isOpen={addVehicleModal} onClose={() => setAddVehicleModal(false)} title={`Add Vehicle Capability — ${selected?.company_name || selected?.companyName}`} size="lg">
        {selected && (
          <div className="mobile-pad mobile-form p-6 grid grid-cols-2 gap-4">
            <div className="col-span-2 bg-navy-50 border border-navy-100 rounded-lg p-3">
              <p className="text-xs text-navy-600 font-medium">Adding vehicle for broker:</p>
              <p className="text-sm text-navy-900 font-bold">{selected.company_name || selected.companyName} ({selected.contact_person || selected.contactPerson || selected.name}) • {selected.mobile}</p>
            </div>
            {isEmployee && user?.canManageBrokers === true && <p className="col-span-2 text-xs text-slate-600">Updates remaining: {selected.employeeUpdatesRemaining ?? '…'}{selected.employeeUpdatesRemaining <= 0 ? ' — maximum reached for this Broker.' : ''}</p>}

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

            <p className="col-span-2 text-xs text-slate-500">Record the vehicle type and weight capacity the broker can arrange. Actual availability is confirmed directly with the broker.</p>
          </div>
        )}
        <div className="modal-actions flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setAddVehicleModal(false)} disabled={submitting}>Cancel</SecondaryButton>
          <PrimaryButton onClick={handleSaveVehicle} disabled={submitting || (isEmployee && selected?.employeeUpdatesRemaining <= 0)}>
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Add Capability'}
          </PrimaryButton>
        </div>
      </Modal>
    </div>
  );
}

// â”€â”€ Smart Broker Card with Action Menu & Contrast Polish â”€â”€
const MAX_ROUTES_SHOWN = 3;

function BrokerCard({
  broker,
  fleet,
  isArchivedView,
  onView,
  onEdit,
  onAddVehicle,
  onArchive,
  onPermanentDelete,
  onRestore,
  onToggleStatus,
  onWhatsApp,
  isEmployee = false,
  isAdmin = false,
  canManageBrokers = false,
}) {
  const [showAllRoutes, setShowAllRoutes] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const b = broker;
  const callHref = driverTelUri(b.mobile);
  const hasFleet = !!fleet && Array.isArray(fleet.types) && fleet.types.length > 0;
  const routeCapabilities = (Array.isArray(b.routes) ? b.routes : [])
    .map((route) => ({ route, label: routeCapabilityLabel(route) }))
    .filter(({ label }) => label);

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
    <div className="broker-card card flex flex-col overflow-hidden hover:shadow-lg transition-shadow duration-200">
      {/* â”€ Card Header: Identity â”€ */}
      <div className="p-5 pb-3">
        <div className="flex items-start gap-3">
          <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 text-white font-bold text-base ${b.status === 'active' && !isArchivedView ? 'bg-navy-600' : 'bg-slate-400'}`}>
            {(b.company_name || 'B').charAt(0)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="mobile-wrap flex items-center justify-between gap-2">
              <h3 className="mobile-untruncate break-words text-sm font-bold text-slate-800 [overflow-wrap:anywhere]">{b.company_name}</h3>
              <StatusBadge status={isArchivedView ? 'inactive' : b.status} />
            </div>
            <p className="mt-0.5 break-words text-xs text-slate-500 [overflow-wrap:anywhere]">{b.contact_person}</p>
          </div>
        </div>

        {/* Contact & Location row (Polished darker text for contrast) */}
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
          <div className="flex items-center gap-1.5 text-slate-700 truncate" title={b.mobile}>
            <span className="font-mono font-medium text-slate-700">{b.mobile}</span>
          </div>
          <div className="mobile-untruncate flex items-center gap-1 text-slate-700 truncate">
            <MapPin className="w-3 h-3 flex-shrink-0 text-slate-500" />
            <span className="font-medium text-slate-700">{b.city ? `${b.city}, ${b.state || ''}` : '—'}</span>
          </div>
          {b.gst_number && (
            <div className="col-span-2 break-all text-slate-600" title={b.gst_number}>
              GSTIN: <span className="font-mono font-medium text-slate-700">{b.gst_number}</span>
            </div>
          )}
        </div>
      </div>

      {/* â”€ Vehicle Capability Summary â”€ */}
      <div className="mx-5 border-t border-slate-100 pt-3 pb-3">
        {routeCapabilities.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {routeCapabilities.slice(0, 3).map(({ route, label }, index) => (
              <span key={`${route.from}-${route.to}-${label}-${index}`} className="inline-flex max-w-full items-center rounded-full bg-navy-50 px-2 py-1 text-[11px] font-medium text-navy-800">
                <span className="break-words whitespace-normal [overflow-wrap:anywhere]">{label}</span>
              </span>
            ))}
            {routeCapabilities.length > 3 && <span className="text-[11px] text-slate-500">+{routeCapabilities.length - 3} more</span>}
          </div>
        ) : hasFleet ? (
          <>
            {/* Vehicle types as pills */}
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {(fleet.types || []).map((t) => (
                <span key={t} className="inline-flex items-center text-[11px] font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded-full">
                  {t}
                </span>
              ))}
            </div>
            <FleetMiniStat icon={<Weight className="w-3 h-3" />} label="Capacity" value={fleet.capacityRange || fleet.weightRange || '—'} />
          </>
        ) : (
          <p className="text-xs text-slate-400 italic py-1">No vehicle capabilities recorded</p>
        )}
      </div>

      {/* â”€ Supported Routes (from broker.routes) â”€ */}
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

      {/* â”€ Card Actions: 2 Primaries + "â‹¯" Menu â”€ */}
      <div className="broker-card-actions mt-auto border-t border-slate-100 px-5 py-3 flex items-center justify-between bg-slate-50/50">
        <div className="mobile-wrap flex items-center gap-2">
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
          {callHref && <a
            href={callHref}
            aria-label={`Call ${b.company_name || b.companyName || b.contact_person || b.contactPerson || 'broker'}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-700 bg-white rounded-lg hover:bg-navy-50 transition-colors border border-navy-200"
          >
            <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" /> Call
          </a>}
        </div>

        {/* â‹¯ Overflow Menu */}
        {isEmployee && canManageBrokers && <span className="mr-2 text-[11px] text-slate-600" role="status">Updates remaining: {b.employeeUpdatesRemaining ?? '…'}{b.employeeUpdatesRemaining <= 0 ? ' · limit reached' : ''}</span>}
        {canManageBrokers && <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen((v) => !v)}
            title="More actions"
            aria-expanded={menuOpen}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 border border-slate-200 transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {menuOpen && canManageBrokers && (
            <div className="absolute right-0 bottom-full mb-1 w-44 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-30 text-xs animate-in fade-in zoom-in-95 duration-100">
              {!isArchivedView ? (
                <>
                  <button
                    onClick={() => { setMenuOpen(false); onEdit(); }}
                    disabled={isEmployee && b.employeeUpdatesRemaining <= 0}
                    title="Edit broker details"
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Pencil className="w-3.5 h-3.5 text-slate-400" /> Edit Broker
                  </button>
                  <button
                    onClick={() => { setMenuOpen(false); onAddVehicle(); }}
                    disabled={isEmployee && b.employeeUpdatesRemaining <= 0}
                    title="Record a vehicle for this broker"
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Plus className="w-3.5 h-3.5 text-slate-400" /> Add Vehicle
                  </button>
                  <button
                    onClick={() => { setMenuOpen(false); onToggleStatus(); }}
                    disabled={isEmployee && b.employeeUpdatesRemaining <= 0}
                    title={b.status === 'active' ? 'Deactivate broker' : 'Activate broker'}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Power className={`w-3.5 h-3.5 ${b.status === 'active' ? 'text-amber-500' : 'text-emerald-500'}`} />
                    {b.status === 'active' ? 'Deactivate' : 'Activate'}
                  </button>
                  {isAdmin && <><div className="my-1 border-t border-slate-100" />
                  <button
                    onClick={() => { setMenuOpen(false); onArchive(); }}
                    title="Archive broker"
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-red-600 hover:bg-red-50 transition-colors"
                  >
                    <Archive className="w-3.5 h-3.5 text-red-500" /> Archive Broker
                  </button></>}
                  {isAdmin && <button
                    onClick={() => { setMenuOpen(false); onPermanentDelete(); }}
                    title="Permanently delete unused broker"
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-red-700 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-red-600" /> Permanently Delete
                  </button>}
                </>
              ) : (
                <>
                  <button
                    onClick={() => { setMenuOpen(false); onRestore(); }}
                    title="Restore broker to active list"
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-emerald-600 hover:bg-emerald-50 transition-colors font-medium"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-emerald-500" /> Restore Broker
                  </button>
                  {isAdmin && <button
                    onClick={() => { setMenuOpen(false); onPermanentDelete(); }}
                    title="Permanently delete unused broker"
                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-red-700 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-red-600" /> Permanently Delete
                  </button>}
                </>
              )}
            </div>
          )}
        </div>}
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

// â”€â”€ Broker Add/Edit Form â”€â”€
export function BrokerForm({ form, setField, errors, stateOptions, canSetStatus = true, capabilityDraftRef }) {
  const capabilityId = useId();
  const [section, setSection] = useState('basic');
  const editorRef = useRef(null);
  const sectionIcons = { basic: Building2, routes: Route, capabilities: Truck, notes: Pencil };
  useEffect(() => {
    const invalid = firstInvalidBrokerSection(errors);
    if (invalid) {
      setSection(invalid);
      editorRef.current?.querySelector(`[data-section-tab="${invalid}"]`)?.focus();
    }
  }, [errors]);
  const selectSection = (id) => {
    setSection(id);
    editorRef.current?.querySelector(`[data-section-tab="${id}"]`)?.focus();
  };
  const nextRouteRow = useRef(0);
  const routeGroups = Array.isArray(form.routes) ? form.routes : [];
  const nextRouteId = () => `draft-${nextRouteRow.current++}`;
  const [draftFrom, setDraftFrom] = useState(() => routeGroups[0]?.from || 'Bhiwandi');
  const [draftTo, setDraftTo] = useState('');
  const [draftState, setDraftState] = useState('');
  const [draftStateHint, setDraftStateHint] = useState('');
  const [draftErrors, setDraftErrors] = useState({});
  const [editingRoute, setEditingRoute] = useState(null);
  const [pendingRemove, setPendingRemove] = useState(null);
  const [draftStatesByDest, setDraftStatesByDest] = useState({});

  const [selectedCapGroupId, setSelectedCapGroupId] = useState('');
  const [selectedCapDestId, setSelectedCapDestId] = useState('');
  const [capDraft, setCapDraft] = useState(() => createBrokerRoute('cap-draft'));
  const [capErrors, setCapErrors] = useState({});
  const [editingCapability, setEditingCapability] = useState(null);

  const effectiveCapGroup = routeGroups.find((g) => g._groupId === selectedCapGroupId)
    || (routeGroups.length === 1 ? routeGroups[0] : null);
  const effectiveCapGroupId = effectiveCapGroup?._groupId || '';
  const capDestList = effectiveCapGroup?.destinations || [];
  const effectiveCapDest = capDestList.find((d) => d._destinationId === selectedCapDestId)
    || (capDestList.length === 1 ? capDestList[0] : null);
  const effectiveCapDestId = effectiveCapDest?._destinationId || '';

  useEffect(() => {
    if (capabilityDraftRef) {
      capabilityDraftRef.current = Boolean(isCapabilityConfigured(capDraft) || editingCapability);
    }
  }, [capDraft, editingCapability, capabilityDraftRef]);

  useEffect(() => {
    if (!editingCapability) return;
    const stillExists = routeGroups.some((g) => g._groupId === editingCapability.groupId
      && g.destinations?.some((d) => d._destinationId === editingCapability.destinationId
        && d.capabilities?.some((c) => c._rowId === editingCapability.rowId)));
    if (!stillExists) {
      setEditingCapability(null);
      setCapDraft(createBrokerRoute('cap-draft'));
      setCapErrors({});
    }
  }, [routeGroups, editingCapability]);

  const fieldError = (rowId, field) => errors[`route-${rowId}-${field}`];
  const logicalRoutes = routeGroups.flatMap((group) =>
    group.destinations.map((destination) => {
      const suggestion = suggestDestinationState(destination.to);
      const manualState = draftStatesByDest[destination._destinationId] || '';
      const originError = destination.capabilities.map((r) => fieldError(r._rowId, 'from')).find(Boolean);
      const destError = destination.capabilities.map((r) => fieldError(r._rowId, 'to')).find(Boolean);
      return {
        groupId: group._groupId,
        destinationId: destination._destinationId,
        from: group.from,
        to: destination.to,
        destination,
        suggestedState: suggestion.state,
        manualState,
        displayState: manualState || suggestion.state || '',
        stateSource: manualState ? 'Draft' : suggestion.state ? 'Auto' : '',
        rowError: originError || destError || '',
      };
    }),
  );

  const focusQuickDestination = () => {
    editorRef.current?.querySelector(`[id="${capabilityId}-quick-to"]`)?.focus();
  };

  const handleDraftToChange = (value) => {
    setDraftTo(value);
    setDraftErrors((prev) => ({ ...prev, to: undefined }));
    const suggestion = suggestDestinationState(value);
    if (suggestion.status === 'suggested') {
      setDraftState(suggestion.state);
      setDraftStateHint('Auto-suggested from city dataset');
    } else if (suggestion.status === 'ambiguous') {
      setDraftState('');
      setDraftStateHint('Multiple states match this city; select state manually if needed');
    } else {
      setDraftState('');
      setDraftStateHint(value.trim() ? 'Custom location — select state manually if needed' : '');
    }
  };

  const handleQuickRouteSubmit = () => {
    const trimmedFrom = canonicalCityName(draftFrom);
    const trimmedTo = canonicalCityName(draftTo);
    const nextErr = {};
    if (!trimmedFrom) nextErr.from = 'Origin is required';
    if (!trimmedTo) nextErr.to = 'Destination is required';
    if (trimmedFrom && trimmedTo && trimmedFrom.toLowerCase() === trimmedTo.toLowerCase()) {
      nextErr.to = 'Origin and destination cannot be the same';
    }
    if (Object.keys(nextErr).length) {
      setDraftErrors(nextErr);
      return;
    }

    const autoState = suggestDestinationState(trimmedTo).state;
    if (editingRoute) {
      const result = updateQuickBrokerRoute(routeGroups, {
        ...editingRoute, from: trimmedFrom, to: trimmedTo, nextGroupId: `${nextRouteId()}-group`,
      });
      if (result.error) {
        setDraftErrors({ to: result.error });
        return;
      }
      setField('routes', result.groups);
      setDraftStatesByDest((prev) => {
        const next = { ...prev };
        if (draftState && draftState !== autoState) next[editingRoute.destinationId] = draftState;
        else delete next[editingRoute.destinationId];
        return next;
      });
      setEditingRoute(null);
    } else {
      const id = nextRouteId();
      const destId = `${id}-destination`;
      const result = upsertQuickBrokerRoute(routeGroups, {
        from: trimmedFrom, to: trimmedTo, groupId: `${id}-group`, destinationId: destId, capabilityId: `${id}-capability`,
      });
      if (result.error) {
        setDraftErrors({ to: result.error });
        return;
      }
      setField('routes', result.groups);
      if (draftState && draftState !== autoState) {
        setDraftStatesByDest((prev) => ({ ...prev, [destId]: draftState }));
      }
    }

    setDraftFrom(trimmedFrom);
    setDraftTo('');
    setDraftState('');
    setDraftStateHint('');
    setDraftErrors({});
    setPendingRemove(null);
    focusQuickDestination();
  };

  const handleStartEditRoute = (row) => {
    setEditingRoute({ groupId: row.groupId, destinationId: row.destinationId });
    setDraftFrom(row.from);
    setDraftTo(row.to);
    setDraftState(row.manualState || row.suggestedState || '');
    setDraftStateHint(row.manualState ? 'Temporary draft state (not saved separately by server)' : row.suggestedState ? 'Auto-suggested from city dataset' : '');
    setDraftErrors({});
    setPendingRemove(null);
    focusQuickDestination();
  };

  const handleCancelEditRoute = () => {
    setEditingRoute(null);
    setDraftTo('');
    setDraftState('');
    setDraftStateHint('');
    setDraftErrors({});
    focusQuickDestination();
  };

  const confirmRemoveRoute = (groupId, destinationId) => {
    setField('routes', removeQuickBrokerRoute(routeGroups, groupId, destinationId));
    setDraftStatesByDest((prev) => {
      const next = { ...prev };
      delete next[destinationId];
      return next;
    });
    if (editingRoute?.destinationId === destinationId) setEditingRoute(null);
    setPendingRemove(null);
  };

  const handleRemoveRoute = (row) => {
    if (routeHasConfiguredCapabilities(row.destination)) {
      setPendingRemove({
        groupId: row.groupId,
        destinationId: row.destinationId,
        from: row.from,
        to: row.to,
        count: row.destination.capabilities.length,
      });
      return;
    }
    confirmRemoveRoute(row.groupId, row.destinationId);
  };

  const handleQuickRouteKeyDown = (event) => {
    if (event.key === 'Enter' && !event.defaultPrevented) {
      event.preventDefault();
      handleQuickRouteSubmit();
    }
  };

  const configuredCapabilities = routeGroups.flatMap((group) =>
    group.destinations.flatMap((destination) =>
      destination.capabilities
        .filter(isCapabilityConfigured)
        .map((route) => ({
          groupId: group._groupId,
          destinationId: destination._destinationId,
          rowId: route._rowId,
          from: canonicalCityName(group.from),
          to: canonicalCityName(destination.to),
          route,
          vehicleDisplay: route.vehicleType === 'Other'
            ? (route.customVehicleType?.trim() || 'Other')
            : (route.vehicleType || '—'),
          capacityDisplay: route.capacity
            ? `${route.capacity}${route.capacityUnit ? ` ${route.capacityUnit}` : ''}`
            : (route.capacityUnit || '—'),
          rowError: fieldError(route._rowId, 'customVehicleType')
            || fieldError(route._rowId, 'containerDetails')
            || fieldError(route._rowId, 'capacity')
            || fieldError(route._rowId, 'capacityUnit')
            || '',
        })),
    ),
  );

  const updateCapDraftField = (field, value) => {
    setCapDraft((prev) => ({
      ...prev,
      [field]: value,
      ...(field === 'vehicleType' && value !== 'Container' ? { containerDetails: '' } : {}),
      ...(field === 'vehicleType' && value === 'Container' && prev.vehicleType !== 'Container' ? { containerDetails: '' } : {}),
      ...(field === 'vehicleType' && value !== 'Other' ? { customVehicleType: '' } : {}),
    }));
    setCapErrors({});
  };

  const handleCapSubmit = () => {
    if (!effectiveCapGroupId || !effectiveCapDestId) {
      setCapErrors({ submit: 'Select From City and To City before adding a capability' });
      return;
    }
    const result = editingCapability
      ? updateRouteCapability(routeGroups, { ...editingCapability, capability: capDraft })
      : upsertRouteCapability(routeGroups, {
        groupId: effectiveCapGroupId,
        destinationId: effectiveCapDestId,
        capability: { ...capDraft, _rowId: nextRouteId() },
      });
    if (result.error) {
      setCapErrors({ submit: result.error });
      return;
    }
    setField('routes', result.groups);
    setCapDraft(createBrokerRoute('cap-draft'));
    setEditingCapability(null);
    setCapErrors({});
  };

  const handleStartEditCapability = (item) => {
    setSelectedCapGroupId(item.groupId);
    setSelectedCapDestId(item.destinationId);
    setEditingCapability({ groupId: item.groupId, destinationId: item.destinationId, rowId: item.rowId });
    setCapDraft({ ...item.route });
    setCapErrors({});
  };

  const handleCancelEditCapability = () => {
    setEditingCapability(null);
    setCapDraft(createBrokerRoute('cap-draft'));
    setCapErrors({});
  };

  const handleRemoveCapability = (item) => {
    setField('routes', removeBrokerCapability(routeGroups, item.groupId, item.destinationId, item.rowId));
    if (editingCapability?.rowId === item.rowId) {
      setEditingCapability(null);
      setCapDraft(createBrokerRoute('cap-draft'));
      setCapErrors({});
    }
  };

  return (
    <div ref={editorRef} className="broker-editor">
      <div role="tablist" aria-label="Broker form sections" className="broker-section-tabs">
        {BROKER_FORM_SECTIONS.map(([id, label], index) => {
          const Icon = sectionIcons[id];
          const invalid = Object.keys(errors).some((key) => errors[key] && brokerErrorSection(key) === id);
          return <button key={id} type="button" role="tab" id={`${capabilityId}-tab-${id}`}
            data-section-tab={id} aria-selected={section === id} aria-controls={`${capabilityId}-panel-${id}`}
            tabIndex={section === id ? 0 : -1} onClick={() => selectSection(id)}
            onKeyDown={(event) => {
              const count = BROKER_FORM_SECTIONS.length;
              const next = event.key === 'ArrowRight' ? (index + 1) % count
                : event.key === 'ArrowLeft' ? (index + count - 1) % count
                : event.key === 'Home' ? 0
                : event.key === 'End' ? count - 1
                : null;
              if (next !== null) { event.preventDefault(); selectSection(BROKER_FORM_SECTIONS[next][0]); }
            }}>
            <Icon aria-hidden="true" className="h-4 w-4 shrink-0" /><span>{label}</span>
            {invalid && <span className="text-red-600" aria-label="Contains errors">!</span>}
          </button>;
        })}
      </div>
      <section hidden={section !== 'basic'} role="tabpanel" id={`${capabilityId}-panel-basic`} aria-labelledby={`${capabilityId}-tab-basic`} className="broker-basic-grid">
      <FormInput id="company_name" label="Company / Transporter Name" required value={form.company_name} onChange={(e) => setField('company_name', e.target.value)} error={errors.company_name || errors.companyName} placeholder="e.g. ABC Transport Co." className="col-span-2" />
      <FormInput id="contact_person" label="Contact Person" required value={form.contact_person} onChange={(e) => setField('contact_person', e.target.value)} error={errors.contact_person || errors.contactPerson} placeholder="Full name" />
      <FormInput id="mobile" label="Mobile Number" required type="tel" maxLength={10} value={form.mobile} onChange={(e) => setField('mobile', e.target.value)} error={errors.mobile} placeholder="10-digit mobile number" />
      <FormInput id="alt_mobile" label="Alternate Mobile" type="tel" maxLength={10} value={form.alt_mobile || ''} onChange={(e) => setField('alt_mobile', e.target.value)} error={errors.alt_mobile || errors.alternateMobile} placeholder="Optional 10-digit mobile" />
      <FormInput id="gst_number" label="GSTIN" value={form.gst_number || ''} onChange={(e) => setField('gst_number', e.target.value)} error={errors.gst_number || errors.gstin} placeholder="e.g. 07AABCS1429B1ZB" />
      <FormInput id="address" label="Office / Garage Address" value={form.address || ''} onChange={(e) => setField('address', e.target.value)} error={errors.address} placeholder="Street / Area / Transport Nagar" className="col-span-2" />
      <CityAutocomplete id="city" label="City" value={form.city || ''} onChange={(value) => setField('city', value)} error={errors.city} placeholder="e.g. Delhi" />
      <FormSelect id="state" label="State" value={form.state || ''} onChange={(e) => setField('state', e.target.value)} options={stateOptions} placeholder="Select state" />
      {canSetStatus && <FormSelect id="status" label="Status" value={form.status} onChange={(e) => setField('status', e.target.value)} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} className="col-span-2" />}
      </section>
      <section hidden={section !== 'notes'} role="tabpanel" id={`${capabilityId}-panel-notes`} aria-labelledby={`${capabilityId}-tab-notes`} className="broker-section-body">
        <FormTextarea id="notes" label="Notes" value={form.notes || ''} onChange={(e) => setField('notes', e.target.value)} error={errors.notes} placeholder="Specialized routes, vehicle types, fleet size, etc." rows={4} />
      </section>

      <section hidden={section !== 'routes'} role="tabpanel" id={`${capabilityId}-panel-routes`} aria-labelledby={`${capabilityId}-tab-routes`} className="broker-section-body">
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <Route className="w-3.5 h-3.5 text-navy-600" />
            Service Routes
          </label>
          <span className="text-[11px] text-slate-500 font-medium">
            {logicalRoutes.length} configured
          </span>
        </div>
        <p className="text-[11px] text-slate-500 mb-3">
          Enter an origin once and add destinations quickly. Destination state is auto-derived where unambiguous; manual state selection is temporary in this session and not saved separately by the server.
        </p>

        <div className="broker-quick-route" onKeyDown={handleQuickRouteKeyDown}>
          <CityAutocomplete
            id={`${capabilityId}-quick-from`}
            label="From City (Origin)"
            required
            value={draftFrom}
            placeholder="Origin city (e.g. Bhiwandi)"
            minChars={2}
            debounceMs={180}
            error={draftErrors.from}
            onChange={(value) => {
              setDraftFrom(value);
              setDraftErrors((prev) => ({ ...prev, from: undefined }));
            }}
          />
          <CityAutocomplete
            id={`${capabilityId}-quick-to`}
            label="To City (Destination)"
            required
            value={draftTo}
            placeholder="Destination city"
            minChars={2}
            debounceMs={180}
            error={draftErrors.to}
            onChange={handleDraftToChange}
          />
          <div>
            <FormSelect
              id={`${capabilityId}-quick-state`}
              label="Destination State"
              value={draftState}
              onChange={(e) => {
                setDraftState(e.target.value);
                setDraftStateHint(e.target.value ? 'Manual draft state (not saved separately by server)' : '');
              }}
              options={stateOptions}
              placeholder="Auto / Select state"
            />
            {draftStateHint && <p className="mt-1 text-[10px] text-slate-500">{draftStateHint}</p>}
          </div>
          <div className="broker-quick-actions">
            <PrimaryButton type="button" onClick={handleQuickRouteSubmit} className="min-h-10">
              {editingRoute ? 'Update Route' : <><Plus className="w-3.5 h-3.5" /> Add Route</>}
            </PrimaryButton>
            {editingRoute && (
              <SecondaryButton type="button" onClick={handleCancelEditRoute} className="min-h-10">
                Cancel Edit
              </SecondaryButton>
            )}
          </div>
        </div>

        {pendingRemove && (
          <div role="alertdialog" aria-label="Confirm route removal" className="mt-3 p-3 rounded-lg border border-amber-200 bg-amber-50 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span>
              <strong>{pendingRemove.from} → {pendingRemove.to}</strong> has {pendingRemove.count} configured vehicle {pendingRemove.count === 1 ? 'capability' : 'capabilities'}. Remove this route and its capabilities?
            </span>
            <div className="flex items-center gap-2">
              <SecondaryButton type="button" onClick={() => setPendingRemove(null)}>Keep Route</SecondaryButton>
              <DangerButton type="button" onClick={() => confirmRemoveRoute(pendingRemove.groupId, pendingRemove.destinationId)}>Confirm Remove</DangerButton>
            </div>
          </div>
        )}

        {logicalRoutes.length > 0 ? (
          <div className="broker-routes-table-wrap mt-4">
            <table className="broker-routes-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>From</th>
                  <th>To</th>
                  <th>State</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {logicalRoutes.map((row, index) => (
                  <tr key={row.destinationId} className={editingRoute?.destinationId === row.destinationId ? 'is-editing' : ''}>
                    <td data-label="#">{index + 1}</td>
                    <td data-label="From">
                      <span className="font-medium text-slate-800">{canonicalCityName(row.from)}</span>
                      {row.rowError && <p role="alert" className="text-[11px] text-rose-600 mt-0.5">{row.rowError}</p>}
                    </td>
                    <td data-label="To">{canonicalCityName(row.to)}</td>
                    <td data-label="State">
                      {row.displayState ? (
                        <span className="inline-flex items-center gap-1 flex-wrap">
                          <span>{row.displayState}</span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded ${row.stateSource === 'Draft' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
                            {row.stateSource}
                          </span>
                        </span>
                      ) : <span className="text-slate-400">—</span>}
                    </td>
                    <td data-label="Actions" className="broker-route-row-actions">
                      <button
                        type="button"
                        onClick={() => handleStartEditRoute(row)}
                        className="btn-secondary px-2.5 py-1.5 text-xs"
                        aria-label={`Edit route ${row.from} to ${row.to}`}
                      >
                        <Pencil aria-hidden="true" className="w-3.5 h-3.5 inline mr-1" />Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveRoute(row)}
                        className="btn-secondary px-2.5 py-1.5 text-xs text-rose-600"
                        aria-label={`Remove route ${row.from} to ${row.to}`}
                      >
                        <X aria-hidden="true" className="w-3.5 h-3.5 inline mr-1" />Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-slate-400 italic mt-4">No service routes configured yet. Enter an origin and destination above and click Add Route.</p>
        )}
        {errors.routes && <p role="alert" className="mt-2 text-xs text-rose-600">{errors.routes}</p>}
      </section>

      <section hidden={section !== 'capabilities'} role="tabpanel" id={`${capabilityId}-panel-capabilities`} aria-labelledby={`${capabilityId}-tab-capabilities`} className="broker-section-body">
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <Truck className="w-3.5 h-3.5 text-navy-600" />
            Destination Vehicle Capabilities
          </label>
          <span className="text-[11px] text-slate-500 font-medium">
            {configuredCapabilities.length} configured
          </span>
        </div>
        <p className="text-[11px] text-slate-500 mb-3">
          Vehicle details are optional. Select a configured route below to add or edit its vehicle capabilities.
        </p>
        {errors.vehicleCapabilities && <p role="alert" className="mb-3 text-xs text-red-600">{errors.vehicleCapabilities}</p>}

        {routeGroups.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center">
            <p className="text-xs text-slate-600 mb-3">Add service routes before configuring vehicle capabilities.</p>
            <SecondaryButton type="button" onClick={() => selectSection('routes')}>Add Service Routes</SecondaryButton>
          </div>
        ) : (
          <>
            <div className="broker-cap-editor">
              <div className="broker-cap-route-row">
                <FormSelect
                  id={`${capabilityId}-cap-from`}
                  label="From City"
                  value={effectiveCapGroupId}
                  onChange={(e) => {
                    setSelectedCapGroupId(e.target.value);
                    setSelectedCapDestId('');
                    setCapErrors({});
                  }}
                  options={routeGroups.map((group) => ({ value: group._groupId, label: canonicalCityName(group.from) || 'Origin' }))}
                  placeholder="Select From City"
                  disabled={Boolean(editingCapability)}
                />
                <FormSelect
                  id={`${capabilityId}-cap-to`}
                  label="To City"
                  value={effectiveCapDestId}
                  onChange={(e) => {
                    setSelectedCapDestId(e.target.value);
                    setCapErrors({});
                  }}
                  options={capDestList.map((dest) => ({ value: dest._destinationId, label: canonicalCityName(dest.to) || 'Destination' }))}
                  placeholder="Select To City"
                  disabled={!effectiveCapGroupId || Boolean(editingCapability)}
                />
              </div>

              <div className="broker-cap-fields">
                <div className="broker-cap-vehicle-field">
                  <FormSelect
                    id={`${capabilityId}-cap-vehicle`}
                    label="Vehicle Type"
                    options={ROUTE_VEHICLE_OPTIONS}
                    placeholder="Select vehicle type"
                    value={capDraft.vehicleType}
                    onChange={(e) => updateCapDraftField('vehicleType', e.target.value)}
                  />
                  {capDraft.vehicleType === 'Other' && (
                    <FormInput
                      id={`${capabilityId}-cap-custom-type`}
                      label="Custom Vehicle Type"
                      maxLength={100}
                      placeholder="e.g. Refrigerated Truck"
                      value={capDraft.customVehicleType || ''}
                      onChange={(e) => updateCapDraftField('customVehicleType', e.target.value)}
                    />
                  )}
                  {capDraft.vehicleType === 'Container' && (
                    <FormInput
                      id={`${capabilityId}-cap-container-details`}
                      label="Container Details"
                      type="text"
                      maxLength={200}
                      placeholder="e.g. 32 Feet Single Axle"
                      value={capDraft.containerDetails || ''}
                      onChange={(e) => updateCapDraftField('containerDetails', e.target.value)}
                    />
                  )}
                </div>
                <FormInput
                  id={`${capabilityId}-cap-capacity`}
                  label="Capacity"
                  type="text"
                  maxLength={50}
                  placeholder="e.g. 15-20, Up to 25, Any"
                  value={capDraft.capacity || ''}
                  onChange={(e) => updateCapDraftField('capacity', e.target.value)}
                />
              </div>

              <div className="broker-cap-actions-row">
                <FormSelect
                  id={`${capabilityId}-cap-unit`}
                  label="Unit"
                  options={ROUTE_UNIT_OPTIONS}
                  placeholder="Select unit"
                  value={capDraft.capacityUnit || ''}
                  onChange={(e) => updateCapDraftField('capacityUnit', e.target.value)}
                />
                <div className="broker-cap-actions">
                  <PrimaryButton type="button" onClick={handleCapSubmit} className="min-h-10">
                    {editingCapability ? 'Update Capability' : <><Plus className="w-3.5 h-3.5" /> Add Capability</>}
                  </PrimaryButton>
                  {editingCapability && (
                    <SecondaryButton type="button" onClick={handleCancelEditCapability} className="min-h-10">
                      Cancel Edit
                    </SecondaryButton>
                  )}
                </div>
              </div>

              {capErrors.submit && <p role="alert" className="text-xs text-rose-600">{capErrors.submit}</p>}
            </div>

            {configuredCapabilities.length > 0 ? (
              <div className="broker-routes-table-wrap mt-4">
                <table className="broker-routes-table broker-capabilities-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>From</th>
                      <th>To</th>
                      <th>Vehicle Type</th>
                      <th>Capacity &amp; Unit</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {configuredCapabilities.map((item, index) => (
                      <tr key={item.rowId} className={editingCapability?.rowId === item.rowId ? 'is-editing' : ''}>
                        <td data-label="#">{index + 1}</td>
                        <td data-label="From"><span className="font-medium text-slate-800">{item.from}</span></td>
                        <td data-label="To">{item.to}</td>
                        <td data-label="Vehicle Type">
                          <div>
                            <span>{item.vehicleDisplay}</span>
                            {item.route.vehicleType?.toLowerCase() === 'container' && item.route.containerDetails?.trim() && (
                              <p className="text-[11px] text-slate-500 mt-0.5 break-words">{item.route.containerDetails.trim()}</p>
                            )}
                            {item.rowError && <p role="alert" className="text-[11px] text-rose-600 mt-0.5">{item.rowError}</p>}
                          </div>
                        </td>
                        <td data-label="Capacity & Unit">{item.capacityDisplay}</td>
                        <td data-label="Actions" className="broker-route-row-actions">
                          <button
                            type="button"
                            onClick={() => handleStartEditCapability(item)}
                            className="btn-secondary px-2.5 py-1.5 text-xs"
                            aria-label={`Edit capability ${index + 1} for ${item.from} to ${item.to}`}
                          >
                            <Pencil aria-hidden="true" className="w-3.5 h-3.5 inline mr-1" />Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveCapability(item)}
                            className="btn-secondary px-2.5 py-1.5 text-xs text-rose-600"
                            aria-label={`Remove capability ${index + 1} for ${item.from} to ${item.to}`}
                          >
                            <X aria-hidden="true" className="w-3.5 h-3.5 inline mr-1" />Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic mt-4">No vehicle capabilities configured yet. Select a route above to add optional vehicle details.</p>
            )}
          </>
        )}
        {errors.routes && <p role="alert" className="mt-2 text-xs text-rose-600">{errors.routes}</p>}
      </section>
    </div>
  );
}

function DetailGrid({ label, value }) {
  return (
    <div className="profile-detail flex gap-3">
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
  const weightRange = summary?.capacityRange || '—';

  return (
    <div className="grid grid-cols-3 gap-3">
      <MiniMetric label="Capability Records" value={vehicles.length} />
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
          const routeCapability = routeCapabilityLabel(r);

          return (
            <div key={idx} className="mobile-wrap py-2 flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-start gap-2 font-medium text-slate-700">
                <MapPin className="w-3.5 h-3.5 mt-0.5 text-navy-500 flex-shrink-0" />
                <div className="min-w-0">
                  <p className="break-words">{typeof r === 'object' ? `${r.from} → ${r.to}` : r}</p>
                  {routeCapability && <p className="mt-0.5 break-words text-[11px] font-normal text-slate-500">{routeCapability}</p>}
                </div>
              </div>
              {!routeCapability && (rFleet ? <span className="text-[10px] text-slate-500 italic">Legacy capability recorded</span> : <span className="text-[10px] text-slate-400 italic">No capability details</span>)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function VehicleRecordsTable({ vehicles = [] }) {
  if (vehicles.length === 0) return <p className="text-xs text-slate-400 italic py-2">No vehicle capabilities linked to this broker.</p>;

  return (
    <div className="border border-slate-200 rounded-lg overflow-hidden">
      <table className="mobile-table w-full text-xs" aria-label="Broker vehicle capabilities" role="table">
        <thead className="bg-slate-50 text-slate-500 border-b border-slate-200" role="rowgroup">
          <tr role="row">
            <th className="py-2 px-3 text-left">Routes Served</th>
            <th className="py-2 px-3 text-left">Type</th>
            <th className="py-2 px-3 text-left">Capacity</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100" role="rowgroup">
          {vehicles.map((v) => {
            const vType = v.vehicle_type || v.vehicleType || '—';
            const cap = v.weight_capacity || v.capacityTons || '—';
            const servesAll = v.servesAllRoutes !== false && v.serves_all_routes !== false;
            const specificRoutes = v.routes || [];

            return (
              <tr key={v.id || v._id} role="row">
                <td role="cell" data-label="Routes Served" className="table-card-wide py-2 px-3 text-slate-700">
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
                <td role="cell" className="table-card-title py-2 px-3 text-slate-600">{vType}</td>
                <td role="cell" data-label="Capacity" className="py-2 px-3 text-slate-600">{cap}T</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
