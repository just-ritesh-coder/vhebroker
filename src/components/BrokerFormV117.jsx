import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MapPin, Plus, Route, X } from 'lucide-react';
import { SecondaryButton } from './Buttons';
import CityAutocomplete from './CityAutocomplete';
import { FormInput, FormSelect, FormTextarea } from './FormFields';
import { INDIAN_LOCATIONS } from '../data/sampleData.js';
import { INDIA_DISTRICT_LOCATIONS } from '../data/indiaDistrictLocations.mjs';
import { searchIndianLocations } from '../utils/locationSearch.mjs';
import {
  createBrokerDestination, createBrokerRoute, createBrokerRouteGroup,
  removeBrokerRouteGroup, ROUTE_CAPACITY_UNITS, ROUTE_VEHICLE_TYPES,
} from '../utils/brokerRoutes.mjs';

const ROUTE_VEHICLE_OPTIONS = ROUTE_VEHICLE_TYPES.map((value) => ({ value, label: value }));
const ROUTE_UNIT_OPTIONS = ROUTE_CAPACITY_UNITS.map((value) => ({ value, label: value }));
const ALL_LOCATIONS = [...INDIAN_LOCATIONS, ...INDIA_DISTRICT_LOCATIONS, { city: 'Bengaluru', state: 'Karnataka' }];

function locationState(city) {
  const normalized = String(city || '').trim().toLowerCase();
  return ALL_LOCATIONS.find((entry) => entry.city.toLowerCase() === normalized)?.state || '';
}

function routeDraftForGroup(group) {
  return {
    groupId: group._groupId,
    state: locationState(group.destinations?.find((destination) => destination.to)?.to),
    input: '',
    cities: (Array.isArray(group.destinations) ? group.destinations : [])
      .filter((destination) => destination.to)
      .map((destination) => ({ destinationId: destination._destinationId, name: destination.to })),
  };
}

function createDraftRoutes(groups) {
  return (Array.isArray(groups) ? groups : []).map(routeDraftForGroup);
}

function CityTagInput({ id, state, value, cities, onChange, onAdd, onRemove, error }) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const locations = useMemo(() => {
    if (!value.trim()) return [];
    return searchIndianLocations(ALL_LOCATIONS, value.trim(), 1, 8)
      .filter((entry) => !state || entry.state === state);
  }, [state, value]);

  useEffect(() => {
    const close = (event) => {
      if (!wrapperRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const addValue = (city) => {
    const next = String(city || '').trim();
    if (!next) return;
    onAdd(next);
    setOpen(false);
  };

  return (
    <div ref={wrapperRef} className="relative">
      <label htmlFor={id} className="form-label block text-xs font-semibold text-slate-700 mb-1">
        Destination Cities<span className="text-red-500 ml-0.5">*</span>
      </label>
      <div
        className={`min-h-11 rounded-lg border bg-white px-2 py-1.5 flex flex-wrap items-center gap-1.5 ${error ? 'border-red-400' : 'border-slate-200'}`}
        onClick={() => document.getElementById(id)?.focus()}
      >
        {cities.map((city) => (
          <span key={city.destinationId} className="inline-flex items-center gap-1 rounded-md bg-navy-50 border border-navy-200 px-2 py-1 text-xs font-medium text-navy-900">
            {city.name}
            <button type="button" className="text-slate-500 hover:text-red-600" onClick={() => onRemove(city.destinationId)} aria-label={`Remove ${city.name}`}>
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={value}
          onChange={(event) => { onChange(event.target.value); setOpen(true); }}
          onFocus={() => setOpen(Boolean(value.trim()))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && value.trim()) {
              event.preventDefault();
              addValue(value);
            }
            if (event.key === 'Escape') setOpen(false);
          }}
          placeholder={cities.length ? 'Type another city...' : 'Search or type a city'}
          className="min-w-[150px] flex-1 border-0 bg-transparent px-1 py-1 text-xs outline-none"
          autoComplete="off"
        />
      </div>
      <p className="mt-1 text-[11px] text-slate-500">Select a city or press Enter to add a custom city.</p>
      {open && value.trim() && (
        <div className="absolute z-50 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl">
          {locations.length ? locations.map((location) => (
            <button key={`${location.city}-${location.state}`} type="button" className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50" onMouseDown={(event) => event.preventDefault()} onClick={() => addValue(location.city)}>
              <span className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5 text-navy-500" />{location.city}</span>
              <span className="text-[10px] text-slate-400">{location.state}</span>
            </button>
          )) : <p className="px-3 py-2 text-xs text-slate-500">No city found. Press Enter to add “{value.trim()}”.</p>}
        </div>
      )}
      {error && <p role="alert" className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  );
}

function CapabilityEditor({ group, destination, capabilityId, errors, onChange, onAdd, onRemove }) {
  const capabilities = Array.isArray(destination.capabilities) && destination.capabilities.length
    ? destination.capabilities : [createBrokerRoute(`${destination._destinationId}-empty-capability`)];
  return (
    <div data-testid="destination-capability-card" data-destination={destination.to || ''} className="h-full rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-col">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-800">Destination: {destination.to || 'Select a city'}</p>
          <p className="text-[11px] text-slate-500">Capabilities apply only to this destination.</p>
        </div>
        <button type="button" onClick={() => onRemove(destination._destinationId)} className="btn-secondary min-h-10 px-3" aria-label={`Remove destination ${destination.to || ''}`}>
          <X className="mr-1 inline h-4 w-4" /> Remove Destination
        </button>
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
        {capabilities.map((capability, capabilityIndex) => (
          <div key={capability._rowId} className="relative grid min-w-0 gap-3 rounded-lg border border-slate-200 bg-white p-3">
            <p className="text-xs font-semibold text-slate-700">Capability {capabilityIndex + 1}</p>
            <FormSelect id={`${capabilityId}-${capability._rowId}-vehicle`} label="Vehicle Type" options={ROUTE_VEHICLE_OPTIONS} placeholder="Select vehicle type" value={capability.vehicleType || ''} onChange={(event) => onChange(destination._destinationId, capability._rowId, 'vehicleType', event.target.value)} />
            {capability.vehicleType === 'Other' && <FormInput id={`${capabilityId}-${capability._rowId}-custom`} label="Custom Vehicle Type" maxLength={100} value={capability.customVehicleType || ''} onChange={(event) => onChange(destination._destinationId, capability._rowId, 'customVehicleType', event.target.value)} />}
            {capability.vehicleType === 'Container' && <FormInput id={`${capabilityId}-${capability._rowId}-container`} label="Container Details" maxLength={200} value={capability.containerDetails || ''} onChange={(event) => onChange(destination._destinationId, capability._rowId, 'containerDetails', event.target.value)} />}
            <FormInput id={`${capabilityId}-${capability._rowId}-capacity`} label="Capacity" maxLength={50} placeholder="e.g. 15-20, Up to 25, Any" value={capability.capacity || ''} onChange={(event) => onChange(destination._destinationId, capability._rowId, 'capacity', event.target.value)} />
            <FormSelect id={`${capabilityId}-${capability._rowId}-unit`} label="Unit" options={ROUTE_UNIT_OPTIONS} placeholder="Select unit" value={capability.capacityUnit || ''} onChange={(event) => onChange(destination._destinationId, capability._rowId, 'capacityUnit', event.target.value)} />
            <button type="button" onClick={() => onRemove(destination._destinationId, capability._rowId)} className="btn-secondary min-h-10 px-3"><X className="mr-1 inline h-4 w-4" /> Remove Capability</button>
            {errors[`route-${capability._rowId}-from`] && <p role="alert" className="text-xs text-red-500">{errors[`route-${capability._rowId}-from`]}</p>}
          </div>
        ))}
      </div>
      <SecondaryButton type="button" className="mt-3 min-h-10" onClick={() => onAdd(destination._destinationId)}><Plus className="w-3.5 h-3.5" /> Add Capability</SecondaryButton>
    </div>
  );
}

export default function BrokerFormV117({ form, setField, errors, stateOptions, canSetStatus = true }) {
  const idPrefix = useId();
  const nextId = useRef(0);
  const routeGroups = Array.isArray(form.routes) ? form.routes : [];
  const [drafts, setDrafts] = useState(() => createDraftRoutes(routeGroups));

  useEffect(() => {
    setDrafts((current) => routeGroups.map((group) => {
      const previous = current.find((draft) => draft.groupId === group._groupId);
      const next = routeDraftForGroup(group);
      return previous ? { ...next, state: previous.state || next.state, input: previous.input || '' } : next;
    }));
  }, [routeGroups]);

  const updateGroup = (groupId, updater) => {
    setField('routes', routeGroups.map((group) => group._groupId === groupId ? updater(group) : group));
  };

  const updateDraft = (groupId, updater) => {
    setDrafts((current) => current.map((draft) => draft.groupId === groupId ? updater(draft) : draft));
  };

  const addOrigin = () => {
    const id = `draft-${nextId.current++}`;
    setField('routes', [...routeGroups, createBrokerRouteGroup(id)]);
  };

  const setState = (groupId, state) => updateDraft(groupId, (draft) => ({ ...draft, state, input: '' }));

  const addCity = (groupId, city) => {
    const draft = drafts.find((item) => item.groupId === groupId);
    const normalized = String(city || '').trim();
    if (!draft || !normalized || draft.cities.some((item) => item.name.toLowerCase() === normalized.toLowerCase())) {
      updateDraft(groupId, (current) => ({ ...current, input: '' }));
      return;
    }
    const group = routeGroups.find((item) => item._groupId === groupId);
    const emptyDestination = group?.destinations?.find((destination) => !destination.to);
    const destinationId = emptyDestination?._destinationId || `draft-${nextId.current++}-destination`;
    updateGroup(groupId, (current) => {
      if (emptyDestination) {
        return { ...current, destinations: current.destinations.map((destination) => destination._destinationId === destinationId ? { ...destination, to: normalized } : destination) };
      }
      return { ...current, destinations: [...current.destinations, { ...createBrokerDestination(destinationId, `${destinationId}-capability`), to: normalized }] };
    });
    updateDraft(groupId, (current) => ({ ...current, input: '', cities: [...current.cities, { destinationId, name: normalized }] }));
  };

  const removeDestination = (groupId, destinationId) => {
    updateGroup(groupId, (current) => ({ ...current, destinations: current.destinations.filter((destination) => destination._destinationId !== destinationId) }));
    updateDraft(groupId, (current) => ({ ...current, cities: current.cities.filter((city) => city.destinationId !== destinationId) }));
  };

  const changeCapability = (groupId, destinationId, rowId, field, value) => {
    updateGroup(groupId, (current) => ({
      ...current,
      destinations: current.destinations.map((destination) => destination._destinationId !== destinationId ? destination : {
        ...destination,
        capabilities: destination.capabilities.map((capability) => capability._rowId !== rowId ? capability : {
          ...capability,
          [field]: value,
          ...(field === 'vehicleType' && value !== 'Container' ? { containerDetails: '' } : {}),
        }),
      }),
    }));
  };

  const addCapability = (groupId, destinationId) => {
    const rowId = `draft-${nextId.current++}-capability`;
    updateGroup(groupId, (current) => ({
      ...current,
      destinations: current.destinations.map((destination) => destination._destinationId === destinationId
        ? { ...destination, capabilities: [...(destination.capabilities || []), createBrokerRoute(rowId)] } : destination),
    }));
  };

  const removeCapability = (groupId, destinationId, rowId) => {
    updateGroup(groupId, (current) => ({
      ...current,
      destinations: current.destinations.map((destination) => {
        if (destination._destinationId !== destinationId) return destination;
        const capabilities = destination.capabilities || [];
        return { ...destination, capabilities: capabilities.length <= 1 ? [createBrokerRoute(`${destinationId}-empty-capability`)] : capabilities.filter((capability) => capability._rowId !== rowId) };
      }),
    }));
  };

  const routeCount = routeGroups.reduce((total, group) => total + (group.destinations || []).filter((destination) => destination.to).length, 0);

  return (
    <div className="mobile-pad mobile-form p-6 space-y-4">
      <section aria-labelledby={`${idPrefix}-basic-details`} className="space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h2 id={`${idPrefix}-basic-details`} className="text-sm font-semibold text-slate-800">Basic Broker Details</h2>
          <p className="text-xs text-slate-500 mt-1">Enter the broker's primary contact and business details.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormInput id="company_name" label="Company / Transporter Name" required value={form.company_name} onChange={(event) => setField('company_name', event.target.value)} error={errors.company_name || errors.companyName} placeholder="e.g. ABC Transport Co." className="sm:col-span-2" />
          <FormInput id="contact_person" label="Contact Person" required value={form.contact_person} onChange={(event) => setField('contact_person', event.target.value)} error={errors.contact_person || errors.contactPerson} placeholder="Full name" />
          <FormInput id="mobile" label="Mobile Number" required type="tel" maxLength={10} value={form.mobile} onChange={(event) => setField('mobile', event.target.value)} error={errors.mobile} placeholder="10-digit mobile number" />
          <FormInput id="alt_mobile" label="Alternate Mobile" type="tel" maxLength={10} value={form.alt_mobile || ''} onChange={(event) => setField('alt_mobile', event.target.value)} error={errors.alt_mobile || errors.alternateMobile} placeholder="Optional 10-digit mobile" />
          <FormInput id="gst_number" label="GSTIN" value={form.gst_number || ''} onChange={(event) => setField('gst_number', event.target.value)} error={errors.gst_number || errors.gstin} placeholder="e.g. 07AABCS1429B1ZB" />
          <FormInput id="address" label="Office / Garage Address" value={form.address || ''} onChange={(event) => setField('address', event.target.value)} error={errors.address} placeholder="Street / Area / Transport Nagar" className="sm:col-span-2" />
          <CityAutocomplete id="city" label="City" value={form.city || ''} onChange={(value) => setField('city', value)} error={errors.city} placeholder="e.g. Delhi" />
          <FormSelect id="state" label="State" value={form.state || ''} onChange={(event) => setField('state', event.target.value)} options={stateOptions} placeholder="Select state" />
          {canSetStatus && <FormSelect id="status" label="Status" value={form.status} onChange={(event) => setField('status', event.target.value)} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} className="sm:col-span-2" />}
          <FormTextarea id="notes" label="Notes" value={form.notes || ''} onChange={(event) => setField('notes', event.target.value)} placeholder="Specialized routes, vehicle types, fleet size, etc." className="sm:col-span-2" rows={3} />
        </div>
      </section>

      <section aria-labelledby={`${idPrefix}-route-corridors`} className="space-y-4 border-t border-slate-200 pt-5">
      <div className="border-b border-slate-100 pb-4">
        <div className="flex items-center justify-between mb-1.5">
          <h2 id={`${idPrefix}-route-corridors`} className="text-sm font-semibold text-slate-800 flex items-center gap-1.5"><Route className="w-4 h-4 text-navy-600" />Service Route Corridors</h2>
          <span className="text-[11px] text-slate-400">{routeCount} destination{routeCount === 1 ? '' : 's'}</span>
        </div>
        <p className="text-xs text-slate-500">Add each corridor with the vehicle type and capacity this broker can arrange.</p>
      </div>

      <div className="space-y-4">
        {routeGroups.map((group, groupIndex) => {
          const draft = drafts.find((item) => item.groupId === group._groupId) || routeDraftForGroup(group);
          const firstCapability = group.destinations?.flatMap((destination) => destination.capabilities || [])[0];
          const routeError = firstCapability ? errors[`route-${firstCapability._rowId}-from`] || errors[`route-${firstCapability._rowId}-to`] : errors.routes;
          return (
            <section key={group._groupId} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:p-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <CityAutocomplete id={`${idPrefix}-${group._groupId}-from`} label={`From City ${groupIndex + 1}`} required value={group.from} placeholder="Search or type origin" minChars={2} debounceMs={180} error={routeError} onChange={(value) => updateGroup(group._groupId, (current) => ({ ...current, from: value }))} />
                  <button type="button" onClick={() => { setField('routes', removeBrokerRouteGroup(routeGroups, group._groupId)); setDrafts((current) => current.filter((item) => item.groupId !== group._groupId)); }} className="btn-secondary mt-3 min-h-11 px-3" aria-label={`Remove From City ${groupIndex + 1}`}><X className="mr-1 inline h-4 w-4" /> Remove From City</button>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <FormSelect id={`${idPrefix}-${group._groupId}-state`} label="Destination State" required value={draft.state} options={stateOptions} placeholder="Select destination state" onChange={(event) => setState(group._groupId, event.target.value)} />
                  <CityTagInput id={`${idPrefix}-${group._groupId}-cities`} state={draft.state} value={draft.input} cities={draft.cities} error={errors.routes} onChange={(value) => updateDraft(group._groupId, (current) => ({ ...current, input: value }))} onRemove={(destinationId) => removeDestination(group._groupId, destinationId)} onAdd={(city) => addCity(group._groupId, city)} />
                </div>
              </div>
              <div data-testid="destination-capability-grid" className="grid min-w-0 grid-cols-1 items-stretch gap-3 lg:grid-cols-2">
                {group.destinations.filter((destination) => destination.to).map((destination) => (
                  <CapabilityEditor key={destination._destinationId} group={group} destination={destination} capabilityId={idPrefix} errors={errors} onChange={(destinationId, rowId, field, value) => changeCapability(group._groupId, destinationId, rowId, field, value)} onAdd={(destinationId) => addCapability(group._groupId, destinationId)} onRemove={(destinationId, rowId) => rowId ? removeCapability(group._groupId, destinationId, rowId) : removeDestination(group._groupId, destinationId)} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
      {routeGroups.length === 0 && <p className="text-xs text-slate-400 italic">No service routes added yet.</p>}
      {errors.routes && <p role="alert" className="text-xs text-rose-600">{errors.routes}</p>}
      <SecondaryButton type="button" onClick={addOrigin}><Plus className="w-3.5 h-3.5" /> Add Another From City</SecondaryButton>
      </section>
    </div>
  );
}
