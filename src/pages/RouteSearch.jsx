import React, { useState, useContext, useRef } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  Search, CheckCircle2, Eye, MessageCircle, Copy, Users,
  ExternalLink, Check, AlertTriangle, RotateCcw, Loader2,
  MapPin,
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

const TYPE_OPTIONS = [
  { value: '', label: 'Any type' },
  ...VEHICLE_TYPES.map((t) => ({ value: t, label: t })),
];

const brokerName = (broker) => broker.brokerName || broker.contactPerson || broker.companyName;

export default function RouteEnquiry() {
  const showToast = useContext(ToastContext);
  const { enquiryDraft } = useOutletContext();
  const [filters, setFilters] = useState(() => enquiryDraft.current);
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
  const searched = searchResult?.from === from && searchResult?.to === to;
  const results = searched ? searchResult.results : [];

  function setFilter(key, value) {
    enquiryDraft.current = { ...enquiryDraft.current, [key]: value };
    setFilters(enquiryDraft.current);
    setFieldErrors((current) => ({ ...current, [key]: undefined }));
    if ((key === 'from_city' || key === 'to_city') && value.trim() !== filters[key].trim()) {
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
    setFieldErrors((current) => ({ ...errors, remark: current.remark }));
    setError(null);
    if (Object.keys(errors).length) return;
    const id = ++searchId.current;
    setSearchResult(null);
    setLoading(true);
    try {
      const data = await routeService.findBrokers(from, to, {
        vehicleType: filters.vehicle_type,
        minCapacity: filters.weight,
      });
      if (id === searchId.current) setSearchResult({ from, to, results: data.results });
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
          />
          <CityAutocomplete
            id="to_city"
            label="To City (Destination)"
            value={filters.to_city}
            onChange={(val) => setFilter('to_city', val)}
            required
            error={fieldErrors.to_city}
            placeholder="Search city, state, or hub..."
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
            label="Min Capacity (Tons)"
            type="number"
            step="any"
            error={fieldErrors.weight}
            value={filters.weight}
            onChange={(e) => setFilter('weight', e.target.value)}
            placeholder="e.g. 15"
          />
          <FormSelect
            id="vehicle_type"
            label="Vehicle Type"
            value={filters.vehicle_type}
            onChange={(e) => setFilter('vehicle_type', e.target.value)}
            options={TYPE_OPTIONS}
          />
          <FormInput
            id="material_type"
            label="Material Type"
            value={filters.material_type}
            onChange={(e) => setFilter('material_type', e.target.value)}
          />
        </div>

        <p className="mb-4 text-sm text-slate-600">
          Matching uses the two cities. Confirm vehicle availability directly with the broker.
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
                    <tr key={broker.id} role="row" className="hover:bg-slate-50 transition-colors bg-emerald-50/30">
                      <td role="cell" className="table-card-indicator px-3 py-3 text-center">
                        <span title="Supported route" aria-label="Supported route">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 inline-block" />
                        </span>
                      </td>
                      <td role="cell" className="table-card-title table-card-title-with-indicator table-cell">
                        <p className="font-semibold text-slate-800 max-w-[150px] truncate">{broker.companyName}</p>
                        <p className="text-xs text-slate-600 truncate">{brokerName(broker)}</p>
                      </td>
                      <td role="cell" data-label="Mobile" className="table-cell font-mono text-slate-700 text-xs font-medium whitespace-nowrap">
                        {broker.mobile || '—'}
                      </td>
                      <td role="cell" data-label="City / State" className="table-cell">{[broker.city, broker.state].filter(Boolean).join(', ') || '—'}</td>
                      <td role="cell" data-label="Broker Corridor" className="table-card-wide table-cell whitespace-nowrap">
                        <div className="flex items-center gap-1 text-xs font-semibold text-navy-900">
                          <MapPin className="w-3.5 h-3.5 text-navy-600 flex-shrink-0" />
                          <span>{broker.matchedRoute.from} → {broker.matchedRoute.to}</span>
                        </div>
                      </td>
                      <td role="cell" className="table-card-actions table-cell">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openWhatsAppModal(broker)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-medium rounded-lg hover:bg-emerald-700 shadow-sm transition-colors whitespace-nowrap"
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
