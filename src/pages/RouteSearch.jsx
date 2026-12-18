import React, { useState, useContext, useRef } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  Search, CheckCircle2, Eye, MessageCircle, Copy, Users,
  ExternalLink, Check, AlertTriangle, RotateCcw, Loader2,
  MapPin, PhoneCall,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import { PrimaryButton, SecondaryButton } from '../components/Buttons';
import { FormInput, FormSelect, FormTextarea } from '../components/FormFields';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import CityAutocomplete from '../components/CityAutocomplete';
import { ToastContext } from '../layouts/AppLayout';
import { routeService } from '../services/routeService';
import { openWhatsApp } from '../services/platform.mjs';
import { VEHICLE_TYPES } from '../data/sampleData';
import { EMPTY_ENQUIRY_DRAFT, getWhatsAppEnquiryUrl, validateRouteEnquiry } from '../utils/routeEnquiry.mjs';
import { driverTelUri } from '../utils/driverPhone.mjs';

const TYPE_OPTIONS = [
  { value: '', label: 'Any type' },
  ...Array.from(new Set([...VEHICLE_TYPES, 'Pickup', 'Other'])).map((t) => ({ value: t, label: t })),
];
const UNIT_OPTIONS = ['MT', 'KG', 'Ton'].map((unit) => ({ value: unit, label: unit }));

const brokerName = (broker) => broker.brokerName || broker.contactPerson || broker.companyName;
const capabilityText = (capability) => [
  capability.vehicleType || 'Vehicle type not recorded',
  capability.capacity ? `${capability.capacity}${capability.capacityUnit ? ` ${capability.capacityUnit}` : ''}` : '',
  capability.vehicleType?.toLowerCase() === 'container' ? capability.containerDetails : '',
].filter(Boolean).join(' • ');

export default function RouteEnquiry() {
  const showToast = useContext(ToastContext);
  const { enquiryDraft } = useOutletContext();
  const [filters, setFilters] = useState(() => ({ ...EMPTY_ENQUIRY_DRAFT, ...enquiryDraft.current }));
  const [searchResult, setSearchResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const searchId = useRef(0);
  const [error, setError] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const [enquiry, setEnquiry] = useState(null);
  const [copied, setCopied] = useState(false);
  const [openingWhatsApp, setOpeningWhatsApp] = useState(false);
  const from = filters.from_city.trim();
  const to = filters.to_city.trim();
  const matchKey = JSON.stringify([
    from, to, filters.vehicle_type === 'Other' ? filters.custom_vehicle_type.trim() : filters.vehicle_type,
    filters.weight, filters.weight_unit,
  ]);
  const searched = searchResult?.matchKey === matchKey;
  const results = searched ? searchResult.results : [];

  function setFilter(key, value) {
    enquiryDraft.current = { ...enquiryDraft.current, [key]: value };
    setFilters(enquiryDraft.current);
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
    if (['from_city', 'to_city', 'vehicle_type', 'custom_vehicle_type', 'weight', 'weight_unit'].includes(key)) {
      searchId.current += 1;
      setSearchResult(null);
      setError(null);
      setLoading(false);
    }
  }

  async function handleSearch(event) {
    event.preventDefault();
    if (loading) return;
    const errors = validateRouteEnquiry(filters);
    const fields = event.currentTarget.elements;
    if (fields.required_quantity.validity.badInput) {
      errors.required_quantity = 'Enter a positive whole number.';
    }
    if (fields.weight.validity.badInput) {
      errors.weight = 'Enter a capacity greater than zero.';
    }
    const requestedVehicleType = filters.vehicle_type === 'Other' ? filters.custom_vehicle_type.trim() : filters.vehicle_type;
    setFieldErrors((current) => ({ ...errors, remark: current.remark }));
    setError(null);
    if (Object.keys(errors).length) return;
    const id = ++searchId.current;
    setSearchResult(null);
    setLoading(true);
    try {
      const data = await routeService.findBrokers(from, to, {
        vehicleType: requestedVehicleType,
        minCapacity: filters.weight,
        capacityUnit: filters.weight_unit,
      });
      if (id === searchId.current) setSearchResult({ matchKey, from, to, results: data.results });
    } catch (err) {
      if (id === searchId.current) setError(err.message || 'Could not find brokers.');
    } finally {
      if (id === searchId.current) setLoading(false);
    }
  }

  function handleClear() {
    searchId.current += 1;
    enquiryDraft.current = EMPTY_ENQUIRY_DRAFT;
    setFilters(EMPTY_ENQUIRY_DRAFT);
    setSearchResult(null);
    setFieldErrors({});
    setError(null);
    setLoading(false);
  }

  function openWhatsAppModal(broker) {
    const remark = filters.remark;
    try {
      const url = getWhatsAppEnquiryUrl(broker.mobile, remark);
      setCopied(false);
      setEnquiry({ broker, remark, url });
    } catch (err) {
      if (!remark.trim()) {
        setFieldErrors((current) => ({ ...current, remark: err.message }));
        document.getElementById('remark')?.focus();
      } else {
        showToast(err.message, 'error');
      }
    }
  }

  async function handleCopyMessage() {
    try {
      await navigator.clipboard.writeText(enquiry.remark);
      setCopied(true);
    } catch {
      showToast('Could not copy the remark.', 'error');
    }
  }

  async function handleOpenWhatsApp() {
    if (!enquiry || openingWhatsApp) return;
    setOpeningWhatsApp(true);
    try {
      await openWhatsApp(enquiry.url);
    } catch (error) {
      showToast(error.message || 'Could not open the WhatsApp enquiry.', 'error');
    } finally {
      setOpeningWhatsApp(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Route Enquiry"
        subtitle="Find active brokers that serve a route"
      />

      {/* Online Error Banner with Retry */}
      {error && (
        <div className="mobile-wrap mb-5 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between text-xs text-red-700 shadow-sm">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <span className="font-medium">Search failed: {error}</span>
          </div>
          <button
            type="submit"
            form="route-enquiry-form"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-800 rounded-lg font-semibold transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Retry Search
          </button>
        </div>
      )}

      <form id="route-enquiry-form" className="card mobile-pad p-6 mb-6" onSubmit={handleSearch} noValidate>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 md:grid-cols-3 desktop:grid-cols-6 gap-4 mb-5">
          <CityAutocomplete
            id="from_city"
            label="From City (Origin)"
            value={filters.from_city}
            onChange={(val) => setFilter('from_city', val)}
            required
            error={fieldErrors.from_city}
            placeholder="Search city, state, or hub..."
            minChars={2}
            debounceMs={180}
          />
          <CityAutocomplete
            id="to_city"
            label="To City (Destination)"
            value={filters.to_city}
            onChange={(val) => setFilter('to_city', val)}
            required
            error={fieldErrors.to_city}
            placeholder="Search city, state, or hub..."
            minChars={2}
            debounceMs={180}
          />
          <FormInput
            id="required_quantity"
            label="Required Trucks (Qty)"
            type="number"
            min="1"
            step="1"
            error={fieldErrors.required_quantity}
            value={filters.required_quantity}
            onChange={(e) => setFilter('required_quantity', e.target.value)}
            placeholder="e.g. 2"
          />
          <FormInput
            id="weight"
            label="Required Capacity"
            type="number"
            step="any"
            error={fieldErrors.weight}
            value={filters.weight}
            onChange={(e) => setFilter('weight', e.target.value)}
            placeholder="e.g. 18"
          />
          <FormSelect id="weight_unit" label="Capacity Unit" value={filters.weight_unit || 'MT'}
            onChange={(e) => setFilter('weight_unit', e.target.value)} options={UNIT_OPTIONS} error={fieldErrors.weight_unit} />
          <FormSelect
            id="vehicle_type"
            label="Vehicle Type"
            value={filters.vehicle_type}
            onChange={(e) => setFilter('vehicle_type', e.target.value)}
            options={TYPE_OPTIONS}
          />
          {filters.vehicle_type === 'Other' && <FormInput id="custom_vehicle_type" label="Custom Vehicle Type"
            maxLength={100} value={filters.custom_vehicle_type || ''} error={fieldErrors.custom_vehicle_type}
            onChange={(e) => setFilter('custom_vehicle_type', e.target.value)} placeholder="e.g. Refrigerated Truck" />}
          <FormInput
            id="material_type"
            label="Material Type"
            value={filters.material_type}
            onChange={(e) => setFilter('material_type', e.target.value)}
          />
        </div>

        <p className="mb-4 text-sm text-slate-600">
          Route matching is directional. Vehicle type is matched against that route's capability; uncertain capacity should be confirmed with the broker. Required truck quantity is a request only, not broker availability.
        </p>
        <FormTextarea
          id="remark"
          label="Remark / Message (required for WhatsApp)"
          className="mb-5"
          value={filters.remark}
          onChange={(e) => setFilter('remark', e.target.value)}
          error={fieldErrors.remark}
        />
        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton type="submit" disabled={loading} className="px-6">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Find Brokers
          </PrimaryButton>
          {Object.values(filters).some(Boolean) && (
            <SecondaryButton onClick={handleClear}>Clear Search</SecondaryButton>
          )}
          {searched && (
            <span role="status" className="text-sm text-slate-500 font-medium ml-2">
              {results.length} matching broker{results.length !== 1 ? 's' : ''}
            </span>
          )}
        </div>
      </form>

      {/* Search Results */}
      {loading ? (
        <div className="card p-12 text-center">
          <Loader2 className="w-8 h-8 text-navy-600 animate-spin mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-700">Searching supported broker routes...</p>
        </div>
      ) : !searched ? (
        <div className="card">
          <EmptyState
            icon={<Search className="w-6 h-6" />}
            title="Find brokers by route"
            description="Enter an origin and destination to find active brokers serving that route."
          />
        </div>
      ) : results.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="No matching brokers"
            description="No active brokers have this origin and destination listed as a supported route."
            action={<SecondaryButton onClick={handleClear}>Reset Filters</SecondaryButton>}
          />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-700">Search Results</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="mobile-table w-full" aria-label="Route enquiry results" role="table">
              <thead className="bg-white border-b border-slate-200" role="rowgroup">
                <tr role="row">
                  {['Match', 'Transporter / Broker', 'Mobile', 'City / State', 'Broker Corridor', 'Actions'].map((h) => (
                    <th key={h} scope="col" role="columnheader" className="table-header">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100" role="rowgroup">
                {results.map((broker) => (
                    <tr key={broker.id} role="row" className={`hover:bg-slate-50 transition-colors ${broker.matchQuality === 'verify' ? 'bg-amber-50/40' : 'bg-emerald-50/30'}`}>
                      <td role="cell" className="table-card-indicator px-3 py-3 text-center">
                        <span title={broker.matchQuality === 'strong' ? 'Route and requested vehicle/capacity criteria matched' : broker.matchQuality === 'route' ? 'Supported route match' : 'Route matched; confirm the highlighted requirements with the broker'} aria-label={broker.matchQuality === 'strong' ? 'Strong match' : broker.matchQuality === 'route' ? 'Route match' : 'Route match, verify with broker'}>
                          {broker.matchQuality === 'verify'
                            ? <AlertTriangle className="w-4 h-4 text-amber-600 inline-block" />
                            : <CheckCircle2 className="w-4 h-4 text-emerald-600 inline-block" />}
                        </span>
                        <p className={`mt-1 text-[10px] font-semibold ${broker.matchQuality === 'verify' ? 'text-amber-700' : 'text-emerald-700'}`}>
                          {broker.matchQuality === 'strong' ? 'Strong Match' : broker.matchQuality === 'route' ? 'Route Match' : 'Verify'}
                        </p>
                      </td>
                      <td role="cell" className="table-card-title table-card-title-with-indicator table-cell">
                        <p className="font-semibold text-slate-800 max-w-[150px] truncate">{broker.companyName}</p>
                        <p className="text-xs text-slate-600 truncate">{brokerName(broker)}</p>
                      </td>
                      <td role="cell" data-label="Mobile" className="table-cell font-mono text-slate-700 text-xs font-medium whitespace-nowrap">
                        {broker.mobile || '—'}
                      </td>
                      <td role="cell" data-label="City / State" className="table-cell">{[broker.city, broker.state].filter(Boolean).join(', ') || '—'}</td>
                      <td role="cell" data-label="Broker Corridor" className="table-card-wide table-cell whitespace-normal">
                        <div className="flex items-center gap-1 text-xs font-semibold text-navy-900">
                          <MapPin className="w-3.5 h-3.5 text-navy-600 flex-shrink-0" />
                          <span className="break-words">{broker.matchedRoute.from} → {broker.matchedRoute.to}</span>
                        </div>
                        <div className="mt-1.5 space-y-1 pl-5">
                          {(broker.matchingCapabilities || []).map((capability, index) => (
                            <div key={`${capability.vehicleType || 'unknown'}-${capability.capacity || ''}-${index}`} className="text-[11px] text-slate-600">
                              <p className="break-words">{capabilityText(capability)}</p>
                              <div className="mt-0.5 flex flex-wrap gap-1">
                                {broker.vehicleMatchStatus === 'matched' && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">Vehicle Match</span>}
                                {broker.vehicleMatchStatus === 'verify' && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">Vehicle Verify</span>}
                                {capability.capacityStatus === 'compatible' && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">Capacity Compatible</span>}
                                {capability.capacityStatus === 'verify' && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">Capacity Verify</span>}
                                {capability.source === 'legacy' && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">Legacy</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td role="cell" className="table-card-actions table-cell">
                        <div className="flex flex-wrap items-center gap-2">
                          {driverTelUri(broker.mobile) && (
                            <a
                              href={driverTelUri(broker.mobile)}
                              aria-label={`Call ${brokerName(broker)}`}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-navy-700 px-3 py-2 text-xs font-medium text-navy-700 transition-colors hover:bg-navy-50 whitespace-nowrap"
                            >
                              <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" /> Call
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => openWhatsAppModal(broker)}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-emerald-700 whitespace-nowrap"
                          >
                            <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                          </button>
                          <Link
                            to={`/brokers?profile=${encodeURIComponent(broker.id)}`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-navy-700 rounded-lg border border-slate-200 hover:bg-navy-50 whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" /> View Profile
                          </Link>
                        </div>
                      </td>
                    </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* WhatsApp Click-to-Chat Preview Modal */}
      <Modal isOpen={Boolean(enquiry)} onClose={() => setEnquiry(null)} title="WhatsApp Click-to-Chat" size="md">
        {enquiry && (
          <div className="mobile-pad p-6">
            {/* Broker & Route Summary Card */}
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 mb-5">
              <div className="mobile-wrap flex items-center justify-between mb-2">
                <p className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Broker Contact</p>
                <span className="text-xs font-mono font-semibold text-emerald-900 bg-emerald-100 px-2 py-0.5 rounded">
                  {enquiry.broker.mobile}
                </span>
              </div>
              <p className="text-sm font-bold text-slate-800">{enquiry.broker.companyName}</p>
              <p className="text-xs text-slate-600 mt-0.5">
                Broker: <span className="font-medium text-slate-800">{brokerName(enquiry.broker)}</span> • Corridor:{' '}
                <span className="font-semibold text-emerald-800">
                  {enquiry.broker.matchedRoute.from} → {enquiry.broker.matchedRoute.to}
                </span>
              </p>
              {enquiry.broker.matchingCapabilities?.length > 0 && <p className="mt-2 text-xs text-slate-700">
                Matched capability: <span className="font-semibold">{enquiry.broker.matchingCapabilities.map(capabilityText).join(' / ')}</span>
              </p>}
              {filters.required_quantity && <p className="mt-1 text-xs text-slate-600">Requested trucks: {filters.required_quantity} (availability to be confirmed)</p>}
            </div>

            {/* Pre-filled Message Preview */}
            <div className="space-y-2 mb-4">
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Remark Preview</p>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-800 font-mono whitespace-pre-wrap leading-relaxed select-all">
                {enquiry.remark}
              </div>
            </div>

            <p className="text-xs text-slate-500 italic">
              Review the remark and press Send in WhatsApp when ready.
            </p>
          </div>
        )}
        <div className="modal-actions flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setEnquiry(null)}>Close</SecondaryButton>
          <SecondaryButton onClick={handleCopyMessage} className="gap-1.5">
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied!' : 'Copy Message'}
          </SecondaryButton>
          <PrimaryButton onClick={handleOpenWhatsApp} disabled={openingWhatsApp} className="bg-emerald-600 hover:bg-emerald-700 gap-1.5">
            <ExternalLink className="w-4 h-4" /> Open WhatsApp
          </PrimaryButton>
        </div>
      </Modal>
    </div>
  );
}
