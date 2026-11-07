import React, { useState, useContext, useMemo } from 'react';
import { Plus, Pencil, Trash2, Truck, Eye } from 'lucide-react';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import { PrimaryButton, SecondaryButton, DangerButton } from '../components/Buttons';
import { SearchInput, FilterDropdown } from '../components/SearchFilter';
import EmptyState from '../components/EmptyState';
import Modal from '../components/Modal';
import { FormInput, FormSelect, FormTextarea } from '../components/FormFields';
import { ToastContext } from '../layouts/AppLayout';
import {
  SAMPLE_VEHICLES, SAMPLE_BROKERS, VEHICLE_TYPES, INDIAN_CITIES,
} from '../data/sampleData';

const TYPE_FILTER_OPTIONS = [
  { value: 'All', label: 'All Types' },
  ...VEHICLE_TYPES.map((t) => ({ value: t, label: t })),
];

const STATUS_FILTER_OPTIONS = [
  { value: 'All', label: 'All Status' },
  { value: 'available', label: 'Available' },
  { value: 'booked', label: 'Booked' },
];

const BROKER_OPTIONS = SAMPLE_BROKERS
  .filter((b) => b.status === 'active')
  .map((b) => ({ value: String(b.id), label: b.company_name, broker: b }));

const CITY_OPTIONS = INDIAN_CITIES.map((c) => ({ value: c, label: c }));
const TYPE_OPTIONS = VEHICLE_TYPES.map((t) => ({ value: t, label: t }));

const EMPTY_FORM = {
  broker_id: '',
  from_location: '',
  to_location: '',
  weight_capacity: '',
  vehicle_type: 'Open Body',
  quantity: '1',
  available_date: '',
  notes: '',
  status: 'available',
};

function formatDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function VehicleAvailability() {
  const showToast = useContext(ToastContext);
  const [vehicles, setVehicles] = useState(SAMPLE_VEHICLES);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const [addModal, setAddModal]       = useState(false);
  const [editModal, setEditModal]     = useState(false);
  const [viewModal, setViewModal]     = useState(false);
  const [deleteModal, setDeleteModal] = useState(false);
  const [selected, setSelected]       = useState(null);
  const [form, setForm]               = useState(EMPTY_FORM);
  const [errors, setErrors]           = useState({});

  // Auto-fill broker fields when broker is selected
  const selectedBroker = useMemo(() => {
    if (!form.broker_id) return null;
    return SAMPLE_BROKERS.find((b) => b.id === Number(form.broker_id)) || null;
  }, [form.broker_id]);

  // Filtered vehicles
  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return vehicles.filter((v) => {
      const matchSearch =
        v.company_name.toLowerCase().includes(q) ||
        v.from_location.toLowerCase().includes(q) ||
        v.to_location.toLowerCase().includes(q);
      const matchType   = typeFilter === 'All' || v.vehicle_type === typeFilter;
      const matchStatus = statusFilter === 'All' || v.status === statusFilter;
      return matchSearch && matchType && matchStatus;
    });
  }, [vehicles, search, typeFilter, statusFilter]);

  function validate(f) {
    const e = {};
    if (!f.broker_id) e.broker_id = 'Select a broker';
    if (!f.from_location) e.from_location = 'Required';
    if (!f.to_location) e.to_location = 'Required';
    if (!f.weight_capacity) e.weight_capacity = 'Required';
    if (!f.available_date) e.available_date = 'Required';
    return e;
  }

  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  function openAdd() {
    setForm(EMPTY_FORM);
    setErrors({});
    setAddModal(true);
  }
  function handleAdd() {
    const e = validate(form);
    if (Object.keys(e).length) { setErrors(e); return; }
    const broker = SAMPLE_BROKERS.find((b) => b.id === Number(form.broker_id));
    const newV = {
      ...form,
      id: Date.now(),
      broker_id: Number(form.broker_id),
      company_name: broker?.company_name || '',
      contact_person: broker?.contact_person || '',
      broker_mobile: broker?.mobile || '',
      weight_capacity: Number(form.weight_capacity),
      quantity: Number(form.quantity),
    };
    setVehicles((prev) => [newV, ...prev]);
    setAddModal(false);
    showToast('Vehicle entry added successfully!', 'success');
  }

  function openEdit(v) {
    setSelected(v);
    setForm({
      ...v,
      broker_id: String(v.broker_id),
      weight_capacity: String(v.weight_capacity),
      quantity: String(v.quantity),
    });
    setErrors({});
    setEditModal(true);
  }
  function handleEdit() {
    const e = validate(form);
    if (Object.keys(e).length) { setErrors(e); return; }
    const broker = SAMPLE_BROKERS.find((b) => b.id === Number(form.broker_id));
    setVehicles((prev) =>
      prev.map((v) =>
        v.id === selected.id
          ? {
              ...v,
              ...form,
              broker_id: Number(form.broker_id),
              company_name: broker?.company_name || v.company_name,
              contact_person: broker?.contact_person || v.contact_person,
              broker_mobile: broker?.mobile || v.broker_mobile,
              weight_capacity: Number(form.weight_capacity),
              quantity: Number(form.quantity),
            }
          : v
      )
    );
    setEditModal(false);
    showToast('Vehicle entry updated!', 'success');
  }

  function openView(v) { setSelected(v); setViewModal(true); }
  function openDelete(v) { setSelected(v); setDeleteModal(true); }
  function handleDelete() {
    setVehicles((prev) => prev.filter((v) => v.id !== selected.id));
    setDeleteModal(false);
    showToast('Vehicle entry removed', 'info');
  }

  return (
    <div>
      <PageHeader
        title="Vehicle Availability"
        subtitle="Manage daily vehicle availability by route, capacity and vehicle type"
        actions={
          <PrimaryButton onClick={openAdd} id="add-vehicle-btn">
            <Plus className="w-4 h-4" /> Add Vehicle Entry
          </PrimaryButton>
        }
      />

      {/* Filter Toolbar */}
      <div className="card p-4 mb-4 flex items-center gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search broker, from city, to city..." className="flex-1" />
        <FilterDropdown value={typeFilter} onChange={setTypeFilter} options={TYPE_FILTER_OPTIONS} className="w-40" />
        <FilterDropdown value={statusFilter} onChange={setStatusFilter} options={STATUS_FILTER_OPTIONS} className="w-36" />
        <span className="text-sm text-slate-400 flex-shrink-0">{filtered.length} of {vehicles.length}</span>
      </div>

      {/* Vehicles Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                {['Transporter / Broker', 'From', 'To', 'Capacity', 'Type', 'Qty', 'Available Date', 'Status', 'Actions'].map((h) => (
                  <th key={h} className="table-header">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9}>
                    <EmptyState
                      icon={<Truck className="w-6 h-6" />}
                      title="No vehicle entries found"
                      description="Add a vehicle entry or adjust your filters."
                    />
                  </td>
                </tr>
              ) : (
                filtered.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50 transition-colors">
                    <td className="table-cell">
                      <p className="font-semibold text-slate-800 max-w-[150px] truncate">{v.company_name}</p>
                      <p className="text-xs text-slate-400">{v.contact_person} • {v.broker_mobile}</p>
                    </td>
                    <td className="table-cell font-medium text-slate-700">{v.from_location}</td>
                    <td className="table-cell font-medium text-slate-700">{v.to_location}</td>
                    <td className="table-cell">
                      <span className="font-semibold text-slate-800">{v.weight_capacity}</span>
                      <span className="text-slate-400 text-xs">T</span>
                    </td>
                    <td className="table-cell">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full">
                        {v.vehicle_type}
                      </span>
                    </td>
                    <td className="table-cell text-center font-semibold text-slate-800">{v.quantity}</td>
                    <td className="table-cell text-slate-600">{formatDate(v.available_date)}</td>
                    <td className="table-cell"><StatusBadge status={v.status} /></td>
                    <td className="table-cell">
                      <div className="flex items-center gap-1">
                        <button title="View" onClick={() => openView(v)} className="p-1.5 rounded-lg text-slate-400 hover:text-navy-600 hover:bg-navy-50 transition-colors">
                          <Eye className="w-4 h-4" />
                        </button>
                        <button title="Edit" onClick={() => openEdit(v)} className="p-1.5 rounded-lg text-slate-400 hover:text-navy-600 hover:bg-navy-50 transition-colors">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button title="Delete" onClick={() => openDelete(v)} className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Modal */}
      <Modal isOpen={addModal} onClose={() => setAddModal(false)} title="Add Vehicle Entry" size="lg">
        <VehicleForm form={form} setField={setField} errors={errors} selectedBroker={selectedBroker} brokerOptions={BROKER_OPTIONS} cityOptions={CITY_OPTIONS} typeOptions={TYPE_OPTIONS} />
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setAddModal(false)}>Cancel</SecondaryButton>
          <PrimaryButton onClick={handleAdd}>Add Entry</PrimaryButton>
        </div>
      </Modal>

      {/* Edit Modal */}
      <Modal isOpen={editModal} onClose={() => setEditModal(false)} title="Edit Vehicle Entry" size="lg">
        <VehicleForm form={form} setField={setField} errors={errors} selectedBroker={selectedBroker} brokerOptions={BROKER_OPTIONS} cityOptions={CITY_OPTIONS} typeOptions={TYPE_OPTIONS} />
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setEditModal(false)}>Cancel</SecondaryButton>
          <PrimaryButton onClick={handleEdit}>Save Changes</PrimaryButton>
        </div>
      </Modal>

      {/* View Modal */}
      <Modal isOpen={viewModal} onClose={() => setViewModal(false)} title="Vehicle Details" size="md">
        {selected && (
          <div className="p-6 space-y-3">
            {[
              ['Transporter / Broker', selected.company_name],
              ['Contact Person', selected.contact_person],
              ['Mobile Number', selected.broker_mobile],
              ['Route', `${selected.from_location} → ${selected.to_location}`],
              ['Vehicle Type', selected.vehicle_type],
              ['Weight Capacity', `${selected.weight_capacity} Tons`],
              ['Available Quantity', `${selected.quantity} vehicle(s)`],
              ['Available Date', formatDate(selected.available_date)],
              ['Status', selected.status],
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

      {/* Delete Confirm */}
      <Modal isOpen={deleteModal} onClose={() => setDeleteModal(false)} title="Delete Vehicle Entry" size="sm">
        <div className="p-6">
          <p className="text-sm text-slate-600">
            Delete vehicle entry <strong>{selected?.from_location} → {selected?.to_location}</strong> ({selected?.company_name})?
          </p>
        </div>
        <div className="flex justify-end gap-2 px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-xl">
          <SecondaryButton onClick={() => setDeleteModal(false)}>Cancel</SecondaryButton>
          <DangerButton onClick={handleDelete}>Delete</DangerButton>
        </div>
      </Modal>
    </div>
  );
}

// Vehicle Form Component
function VehicleForm({ form, setField, errors, selectedBroker, brokerOptions, cityOptions, typeOptions }) {
  return (
    <div className="p-6 grid grid-cols-2 gap-4">
      <FormSelect id="broker_id" label="Select Transporter / Broker" required value={form.broker_id} onChange={(e) => setField('broker_id', e.target.value)} options={brokerOptions} placeholder="— Select active broker —" error={errors.broker_id} className="col-span-2" />

      {/* Auto-filled broker details card */}
      {selectedBroker && (
        <div className="col-span-2 grid grid-cols-3 gap-3 bg-navy-50 border border-navy-100 rounded-lg p-3">
          <div>
            <p className="text-xs text-navy-500 font-medium">Company Name</p>
            <p className="text-sm text-navy-800 font-semibold truncate">{selectedBroker.company_name}</p>
          </div>
          <div>
            <p className="text-xs text-navy-500 font-medium">Contact Person</p>
            <p className="text-sm text-navy-800 truncate">{selectedBroker.contact_person}</p>
          </div>
          <div>
            <p className="text-xs text-navy-500 font-medium">Mobile</p>
            <p className="text-sm text-navy-800 font-mono">{selectedBroker.mobile}</p>
          </div>
        </div>
      )}

      <FormSelect id="from_location" label="From Location (Origin)" required value={form.from_location} onChange={(e) => setField('from_location', e.target.value)} options={cityOptions} placeholder="— Select city —" error={errors.from_location} />
      <FormSelect id="to_location" label="To Location (Destination)" required value={form.to_location} onChange={(e) => setField('to_location', e.target.value)} options={cityOptions} placeholder="— Select city —" error={errors.to_location} />
      <FormInput id="weight_capacity" label="Weight Capacity (Tons)" required type="number" min="1" value={form.weight_capacity} onChange={(e) => setField('weight_capacity', e.target.value)} placeholder="e.g. 20" error={errors.weight_capacity} />
      <FormSelect id="vehicle_type" label="Vehicle Type" required value={form.vehicle_type} onChange={(e) => setField('vehicle_type', e.target.value)} options={typeOptions} />
      <FormInput id="quantity" label="Vehicle Quantity" required type="number" min="1" value={form.quantity} onChange={(e) => setField('quantity', e.target.value)} placeholder="e.g. 2" />
      <FormInput id="available_date" label="Available Date" required type="date" value={form.available_date} onChange={(e) => setField('available_date', e.target.value)} error={errors.available_date} />
      <FormSelect id="status" label="Availability Status" value={form.status} onChange={(e) => setField('status', e.target.value)} options={[{ value: 'available', label: 'Available' }, { value: 'booked', label: 'Booked' }]} className="col-span-2" />
      <FormTextarea id="notes" label="Vehicle / Route Notes" value={form.notes || ''} onChange={(e) => setField('notes', e.target.value)} placeholder="Body specs (e.g. 32ft MXL, High Bed), GPS status, etc." className="col-span-2" rows={2} />
    </div>
  );
}
