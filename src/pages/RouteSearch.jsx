import React, { useState, useContext } from 'react';
import { Search, CheckCircle2, Truck, MessageCircle, Copy, ExternalLink, Check } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import { PrimaryButton, SecondaryButton } from '../components/Buttons';
import { FormInput, FormSelect } from '../components/FormFields';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import { ToastContext } from '../layouts/AppLayout';
import { SAMPLE_VEHICLES, VEHICLE_TYPES, INDIAN_CITIES } from '../data/sampleData';

const CITY_OPTIONS = INDIAN_CITIES.map((c) => ({ value: c, label: c }));
const TYPE_OPTIONS = [
  { value: 'All', label: 'All Types' },
  ...VEHICLE_TYPES.map((t) => ({ value: t, label: t })),
];

const EMPTY_FILTERS = {
  from_city: '',
  to_city: '',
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

  // WhatsApp click-to-chat modal state
  const [whatsappModal, setWhatsappModal] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState(null);
  const [copied, setCopied] = useState(false);

  const setFilter = (k, v) => setFilters((f) => ({ ...f, [k]: v }));

  function handleSearch() {
    const q = filters;
    const r = SAMPLE_VEHICLES.filter((v) => {
      const matchFrom = !q.from_city || v.from_location.toLowerCase().includes(q.from_city.toLowerCase());
      const matchTo = !q.to_city || v.to_location.toLowerCase().includes(q.to_city.toLowerCase());
      const matchWeight = !q.weight || v.weight_capacity >= Number(q.weight);
      const matchType = q.vehicle_type === 'All' || !q.vehicle_type || v.vehicle_type === q.vehicle_type;
      const matchDate = !q.required_date || v.available_date <= q.required_date;
      return matchFrom && matchTo && matchWeight && matchType && matchDate;
    });
    setResults(r);
    setSearched(true);
  }

  function handleClear() {
    setFilters(EMPTY_FILTERS);
    setSearched(false);
    setResults([]);
  }

  // Exact match criteria
  function isExactMatch(v) {
    const q = filters;
    return (
      (!q.from_city || v.from_location.toLowerCase() === q.from_city.toLowerCase()) &&
      (!q.to_city || v.to_location.toLowerCase() === q.to_city.toLowerCase()) &&
      (q.vehicle_type === 'All' || !q.vehicle_type || v.vehicle_type === q.vehicle_type)
    );
  }

  // Generate WhatsApp message template
  function getWhatsAppMessage(v) {
    if (!v) return '';
    return (
      `Hello ${v.contact_person} ji (${v.company_name}),\n\n` +
      `Regarding your available vehicle listed in Veer Hanuman Express Transport:\n` +
      `• Route: ${v.from_location} to ${v.to_location}\n` +
      `• Vehicle Type: ${v.vehicle_type}\n` +
      `• Capacity: ${v.weight_capacity} Tons (${v.quantity} vehicle${v.quantity > 1 ? 's' : ''})\n` +
      `• Available Date: ${formatDate(v.available_date)}\n` +
      (v.notes ? `• Details: ${v.notes}\n` : '') +
      `\nPlease share current availability and status for loading.\n\n` +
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
    const phone = selectedVehicle.broker_mobile.replace(/\D/g, '');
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
        subtitle="Match available vehicles by route, weight capacity, vehicle type and date"
      />

      {/* Search Form Card (Preserved Approved UI) */}
      <div className="card p-6 mb-6">
        <div className="grid grid-cols-5 gap-4 mb-5">
          <FormSelect
            id="from_city"
            label="From City (Origin)"
            value={filters.from_city}
            onChange={(e) => setFilter('from_city', e.target.value)}
            options={CITY_OPTIONS}
            placeholder="— Any city —"
          />
          <FormSelect
            id="to_city"
            label="To City (Destination)"
            value={filters.to_city}
            onChange={(e) => setFilter('to_city', e.target.value)}
            options={CITY_OPTIONS}
            placeholder="— Any city —"
          />
          <FormInput
            id="weight"
            label="Required Weight (Tons)"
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
        <div className="flex items-center gap-3">
          <PrimaryButton onClick={handleSearch} id="search-vehicles-btn" className="px-6">
            <Search className="w-4 h-4" /> Find Available Vehicles
          </PrimaryButton>
          {searched && (
            <SecondaryButton onClick={handleClear}>Clear Search</SecondaryButton>
          )}
          {searched && (
            <span className="text-sm text-slate-500 font-medium">
              {results.length} vehicle{results.length !== 1 ? 's' : ''} matched
            </span>
          )}
        </div>
      </div>

      {/* Search Results */}
      {!searched ? (
        <div className="card">
          <EmptyState
            icon={<Search className="w-6 h-6" />}
            title="Search for available vehicles"
            description="Enter route criteria above and click 'Find Available Vehicles' to view matching fleet entries."
          />
        </div>
      ) : results.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Truck className="w-6 h-6" />}
            title="No vehicles matched"
            description="No vehicles match your current search criteria. Try broadening your route or weight filters."
          />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-3">
            <h2 className="text-sm font-semibold text-slate-700">Search Results</h2>
            <div className="flex items-center gap-3 ml-auto text-xs text-slate-500">
              <span className="flex items-center gap-1.5 font-medium text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Exact route & type match
              </span>
              <span className="flex items-center gap-1.5 font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                <span className="w-3 h-3 rounded-full border border-slate-400 inline-block" /> Partial match
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-white border-b border-slate-200">
                <tr>
                  {['Match', 'Transporter / Broker', 'Contact', 'Mobile', 'Route', 'Type', 'Capacity', 'Qty', 'Available Date', 'Status', 'Action'].map((h) => (
                    <th key={h} className="table-header">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((v) => {
                  const exact = isExactMatch(v);
                  return (
                    <tr key={v.id} className={`hover:bg-slate-50 transition-colors ${exact ? 'bg-emerald-50/40' : ''}`}>
                      <td className="px-3 py-3 text-center">
                        {exact ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 inline-block" title="Exact match" />
                        ) : (
                          <span className="w-3.5 h-3.5 rounded-full border border-slate-300 inline-block" title="Partial match" />
                        )}
                      </td>
                      <td className="table-cell font-semibold text-slate-800 max-w-[140px] truncate">{v.company_name}</td>
                      <td className="table-cell text-slate-600">{v.contact_person}</td>
                      <td className="table-cell font-mono text-slate-600 text-xs">{v.broker_mobile}</td>
                      <td className="table-cell whitespace-nowrap text-slate-800 font-medium">
                        {v.from_location} → {v.to_location}
                      </td>
                      <td className="table-cell">
                        <span className="inline-flex text-xs font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">
                          {v.vehicle_type}
                        </span>
                      </td>
                      <td className="table-cell font-medium">
                        {v.weight_capacity}<span className="text-slate-400 text-xs">T</span>
                      </td>
                      <td className="table-cell text-center font-semibold text-slate-800">{v.quantity}</td>
                      <td className="table-cell text-slate-600">{formatDate(v.available_date)}</td>
                      <td className="table-cell"><StatusBadge status={v.status} /></td>
                      <td className="table-cell">
                        <button
                          onClick={() => openWhatsAppModal(v)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-medium rounded-lg hover:bg-emerald-700 shadow-sm transition-colors"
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
            <div className="bg-emerald-50/70 border border-emerald-100 rounded-xl p-4 mb-5">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Broker Contact</p>
                <span className="text-xs font-mono font-semibold text-emerald-900 bg-emerald-100 px-2 py-0.5 rounded">
                  +91 {selectedVehicle.broker_mobile}
                </span>
              </div>
              <p className="text-sm font-bold text-slate-800">{selectedVehicle.company_name}</p>
              <p className="text-xs text-slate-600 mt-0.5">
                Contact: <span className="font-medium text-slate-800">{selectedVehicle.contact_person}</span> • Route:{' '}
                <span className="font-semibold text-emerald-800">
                  {selectedVehicle.from_location} → {selectedVehicle.to_location}
                </span>
              </p>
            </div>

            {/* Pre-filled Message Preview */}
            <div className="space-y-2 mb-4">
              <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex items-center justify-between">
                <span>Pre-filled Message Preview</span>
                <span className="text-[11px] font-normal text-slate-400">Admin manually sends from WhatsApp</span>
              </label>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-800 font-mono whitespace-pre-wrap leading-relaxed select-all">
                {getWhatsAppMessage(selectedVehicle)}
              </div>
            </div>

            <p className="text-xs text-slate-500 italic">
              Note: Clicking &quot;Open WhatsApp&quot; will launch WhatsApp / WhatsApp Web with this message pre-filled. You can review or edit before sending.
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
