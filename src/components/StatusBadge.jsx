import React from 'react';

const STATUS_CONFIG = {
  // Broker statuses
  active:              { label: 'Active',              classes: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  inactive:            { label: 'Inactive',            classes: 'bg-slate-100 text-slate-500 border border-slate-200' },
  // Vehicle statuses (Available: green, Partially Available: orange, Unavailable: red)
  Available:           { label: 'Available',           classes: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  available:           { label: 'Available',           classes: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  'Partially Available': { label: 'Partially Available', classes: 'bg-amber-50 text-amber-700 border border-amber-200' },
  partially_available: { label: 'Partially Available', classes: 'bg-amber-50 text-amber-700 border border-amber-200' },
  Unavailable:         { label: 'Unavailable',         classes: 'bg-rose-50 text-rose-700 border border-rose-200' },
  unavailable:         { label: 'Unavailable',         classes: 'bg-rose-50 text-rose-700 border border-rose-200' },
  booked:              { label: 'Unavailable',         classes: 'bg-rose-50 text-rose-700 border border-rose-200' },
};

export default function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || { label: status, classes: 'bg-slate-100 text-slate-600 border border-slate-200' };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${cfg.classes}`}>
      {cfg.label}
    </span>
  );
}
