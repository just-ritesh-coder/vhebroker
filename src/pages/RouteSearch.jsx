import React, { useState, useContext } from 'react';
import {
  Search, CheckCircle2, Truck, MessageCircle, Copy,
  ExternalLink, Check, AlertTriangle, RotateCcw, Loader2,
  MapPin, Weight,
} from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import { PrimaryButton, SecondaryButton } from '../components/Buttons';
import { FormInput, FormSelect } from '../components/FormFields';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import CityAutocomplete from '../components/CityAutocomplete';
import { ToastContext } from '../layouts/AppLayout';
import { routeService } from '../services/routeService';
import { VEHICLE_TYPES } from '../data/sampleData';

const TYPE_OPTIONS = [
  { value: 'All', label: 'All Types' },
  ...VEHICLE_TYPES.map((t) => ({ value: t, label: t })),
];

const EMPTY_FILTERS = {
  from_city: '',
  to_city: '',
  required_quantity: '1',
  weight: '',
  vehicle_type: 'All',
  required_date: '',
};

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function RouteSearch() {
  const showToast = useContext(ToastContext);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [searched, setSearched] = useState(false);
  const [results, setResults] = useState([]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // WhatsApp click-to-chat modal state
  const [whatsappModal, setWhatsappModal] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [copied, setCopied] = useState(false);

  const setFilter = (k, v) => setFilters((f) => ({ ...f, [k]: v }));

  async function handleSearch() {
    setLoading(true);
    setError(null);
    try {
      const data = await routeService.search({
        from_city: filters.from_city || undefined,
        to_city: filters.to_city || undefined,
        required_quantity: filters.required_quantity || 1,
        weight: filters.weight || undefined,
        vehicle_type: filters.vehicle_type !== 'All' ? filters.vehicle_type : undefined,
        required_date: filters.required_date || undefined,
      });

      setResults(data?.results || []);
      setTotalMatched(data?.totalMatched || 0);
      setSearched(true);
    } catch (err) {
      setError(err.message || 'Failed to match route vehicles');
      showToast(err.message || 'Route search failed', 'error');
    } finally {
      setLoading(false);
    }
  }

  function handleClear() {
    setFilters(EMPTY_FILTERS);
    setSearched(false);
    setResults([]);
    setTotalMatched(0);
    setError(null);
  }

  // Generate WhatsApp message template based on real matched data
  function getWhatsAppMessage(v) {
    if (!v) return '';
    const reqQty = filters.required_quantity || 1;
    const dateStr = filters.required_date ? formatDate(filters.required_date) : 'immediate';

    return (
      `Hello ${v.contact_person} ji (${v.company_name}),\n\n` +
      `Regarding your vehicle availability listed in Veer Hanuman Express:\n` +
      `• Corridor / Route: ${v.matched_route}\n` +
      `• Vehicle Type: ${v.vehicle_type} (${v.weight_capacity} Tons)\n` +
      `• Currently Available: ${v.available_quantity} of ${v.quantity} truck(s)\n` +
      `• Our Requirement: ${reqQty} truck(s) for loading by ${dateStr}\n` +
      (v.notes ? `• Fleet Details: ${v.notes}\n` : '') +
      `\nPlease confirm current availability and dispatch status.\n\n` +
      `Regards,\nVeer Hanuman Express`
    );
  }

  function openWhatsAppModal(v) {
    setSelectedVehicle(v);
    setCopied(false);
    setWhatsappModal(true);
  }

  function handleCopyMessage() {
    const msg = getWhatsAppMessage(selectedVehicle);
    navigator.clipboard.writeText(msg);
    setCopied(true);
    showToast('Message copied to clipboard!', 'success');
    setTimeout(() => setCopied(false), 2500);
  }

  function handleOpenWhatsApp() {
    if (!selectedVehicle) return;
    const phone = (selectedVehicle.broker_mobile || '').replace(/\D/g, '');
    const cleanPhone = phone.startsWith('91') ? phone : `91${phone}`;
    const text = encodeURIComponent(getWhatsAppMessage(selectedVehicle));
    const url = `https://wa.me/${cleanPhone}?text=${text}`;

    window.open(url, '_blank');
    showToast('Opening WhatsApp Click-to-Chat...', 'info');
  }

  return (
    <div>
      <PageHeader
        title="Route Search"
        subtitle="Match broker capability corridors and live vehicle availability by route, required quantity, and weight"
      />

      {/* Online Error Banner with Retry */}
      {error && (
        <div className="mb-5 p-4 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between text-xs text-red-700 shadow-sm">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <span className="font-medium">Search failed: {error}</span>
          </div>
          <button
            onClick={handleSearch}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-800 rounded-lg font-semibold transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Retry Search
          </button>
        </div>
      )}

      {/* Search Form Card (With Required Quantity integration) */}
      <div className="card p-6 mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-5">
          <CityAutocomplete
            id="from_city"
            label="From City (Origin)"
            value={filters.from_city}
            onChange={(val) => setFilter('from_city', val)}
            placeholder="Search city, state, or hub..."
          />
          <CityAutocomplete
            id="to_city"
            label="To City (Destination)"
            value={filters.to_city}
            onChange={(val) => setFilter('to_city', val)}
            placeholder="Search city, state, or hub..."
          />
          <FormInput
            id="required_quantity"
            label="Required Trucks (Qty)"
            type="number"
            min="1"
            value={filters.required_quantity}
            onChange={(e) => setFilter('required_quantity', e.target.value)}
            placeholder="e.g. 2"
          />
          <FormInput
            id="weight"
            label="Min Capacity (Tons)"
            type="number"
            min="1"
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
            id="required_date"
            label="Required By Date"
            type="date"
            value={filters.required_date}
            onChange={(e) => setFilter('required_date', e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton onClick={handleSearch} disabled={loading} id="search-vehicles-btn" className="px-6">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Find Available Vehicles
          </PrimaryButton>
          {searched && (
            <SecondaryButton onClick={handleClear} disabled={loading}>Clear Search</SecondaryButton>
          )}
          {searched && (
            <span className="text-sm text-slate-500 font-medium ml-2">
              {totalMatched} vehicle{totalMatched !== 1 ? 's' : ''} matched across qualified broker corridors
            </span>
          )}
        </div>
      </div>

      {/* Search Results */}
      {loading ? (
        <div className="card p-12 text-center">
          <Loader2 className="w-8 h-8 text-navy-600 animate-spin mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-700">Searching broker corridors and live fleet...</p>
          <p className="text-xs text-slate-400 mt-1">Matching routes against active registered transporters.</p>
        </div>
      ) : !searched ? (
        <div className="card">
          <EmptyState
            icon={<Search className="w-6 h-6" />}
            title="Search for available vehicles"
            description="Enter origin, destination, and required quantity to discover matching transporters and live vehicles."
          />
        </div>
      ) : results.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Truck className="w-6 h-6" />}
            title="No vehicles matched"
            description="No active brokers with matching corridors have sufficient available fleet. Try broadening your criteria."
            action={<SecondaryButton onClick={handleClear}>Reset Filters</SecondaryButton>}
          />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-700">Search Results ({results.length})</h2>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="flex items-center gap-1.5 font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Exact corridor & full quantity
              </span>
              <span className="flex items-center gap-1.5 font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" /> Partial match / quantity
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-white border-b border-slate-200">
                <tr>
                  {['Match', 'Transporter / Broker', 'Mobile', 'Broker Corridor', 'Type', 'Capacity', 'Availability', 'Status', 'Action'].map((h) => (
                    <th key={h} className="table-header">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((v) => {
                  const exact = v.isExactMatch;
                  const reqQty = Number(filters.required_quantity) || 1;
                  const avail = v.available_quantity ?? 0;
                  const hasFullQty = avail >= reqQty;

                  return (
                    <tr key={v.id || v._id} className={`hover:bg-slate-50 transition-colors ${exact ? 'bg-emerald-50/30' : ''}`}>
                      <td className="px-3 py-3 text-center">
                        {exact ? (
                          <span title="Exact corridor and required quantity available">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 inline-block" />
                          </span>
                        ) : (
                          <span title="Partial corridor or quantity match">
                            <span className="w-3.5 h-3.5 rounded-full border border-amber-400 bg-amber-50 inline-block" />
                          </span>
                        )}
                      </td>
                      <td className="table-cell">
                        <p className="font-semibold text-slate-800 max-w-[150px] truncate">{v.company_name}</p>
                        <p className="text-xs text-slate-400 truncate">{v.contact_person}</p>
                      </td>
                      <td className="table-cell font-mono text-slate-700 text-xs font-medium whitespace-nowrap">
                        {v.broker_mobile}
                      </td>
                      <td className="table-cell whitespace-nowrap">
                        <div className="flex items-center gap-1 text-xs font-semibold text-navy-900">
                          <MapPin className="w-3.5 h-3.5 text-navy-600 flex-shrink-0" />
                          <span>{v.matched_route}</span>
                        </div>
                      </td>
                      <td className="table-cell">
                        <span className="inline-flex text-xs font-medium text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-full whitespace-nowrap">
                          {v.vehicle_type}
                        </span>
                      </td>
                      <td className="table-cell font-bold text-slate-800">
                        {v.weight_capacity}<span className="text-slate-400 text-xs font-normal">T</span>
                      </td>
                      <td className="table-cell whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="text-xs font-medium text-slate-700">
                            <strong className={hasFullQty ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'}>
                              {avail}
                            </strong>{' '}
                            of <span className="font-semibold">{v.quantity}</span> avail
                          </span>
                          <span className="text-[10px] font-medium">
                            {v.perRouteSummary?.sufficiencyStatus ? (
                              <span className={v.perRouteSummary.sufficiencyStatus === 'Available' ? 'text-emerald-600' : 'text-amber-600 font-semibold'}>
                                {v.perRouteSummary.sufficiencyStatus}
                              </span>
                            ) : (
                              <span className="text-slate-400">Req: <strong>{reqQty}</strong> truck{reqQty > 1 ? 's' : ''}</span>
                            )}
                          </span>
                        </div>
                      </td>
                      <td className="table-cell">
                        <StatusBadge status={v.status} />
                      </td>
                      <td className="table-cell">
                        <button
                          onClick={() => openWhatsAppModal(v)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-medium rounded-lg hover:bg-emerald-700 shadow-sm transition-colors whitespace-nowrap"
                          title="Contact Broker via WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* WhatsApp Click-to-Chat Preview Modal */}
      <Modal isOpen={whatsappModal} onClose={() => setWhatsappModal(false)} title="WhatsApp Click-to-Chat" size="md">
        {selectedVehicle && (
          <div className="p-6">
            {/* Broker & Route Summary Card */}
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 mb-5">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Broker Contact</p>
                <span className="text-xs font-mono font-semibold text-emerald-900 bg-emerald-100 px-2 py-0.5 rounded">
                  +91 {selectedVehicle.broker_mobile}
                </span>
              </div>
              <p className="text-sm font-bold text-slate-800">{selectedVehicle.company_name}</p>
              <p className="text-xs text-slate-600 mt-0.5">
                Contact: <span className="font-medium text-slate-800">{selectedVehicle.contact_person}</span> • Corridor:{' '}
                <span className="font-semibold text-emerald-800">
                  {selectedVehicle.matched_route}
                </span>
              </p>
            </div>

            {/* Pre-filled Message Preview */}
            <div className="space-y-2 mb-4">
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex items-center justify-between">
                <span>Pre-filled WhatsApp Template</span>
                <span className="text-[11px] font-normal text-slate-400">Admin sends directly via WhatsApp</span>
              </label>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-800 font-mono whitespace-pre-wrap leading-relaxed select-all">
                {getWhatsAppMessage(selectedVehicle)}
              </div>
            </div>

            <p className="text-xs text-slate-500 italic">
              Clicking &quot;Open WhatsApp&quot; will launch WhatsApp with this message pre-filled. You can review or edit before sending.
            </p>
          </div>
        )}
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setWhatsappModal(false)}>Close</SecondaryButton>
          <SecondaryButton onClick={handleCopyMessage} className="gap-1.5">
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied!' : 'Copy Message'}
          </SecondaryButton>
          <PrimaryButton onClick={handleOpenWhatsApp} className="bg-emerald-600 hover:bg-emerald-700 gap-1.5">
            <ExternalLink className="w-4 h-4" /> Open WhatsApp
          </PrimaryButton>
        </div>
      </Modal>
    </div>
  );
}
