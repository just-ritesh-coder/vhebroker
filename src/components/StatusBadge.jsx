import React from 'react';

const STATUS_CONFIG = {
  // Broker statuses
  active:    { label: 'Active',     classes: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  inactive:  { label: 'Inactive',   classes: 'bg-slate-100 text-slate-500 border border-slate-200' },
  // Vehicle statuses
  available: { label: 'Available',  classes: 'bg-blue-50 text-blue-700 border border-blue-200' },
  booked:    { label: 'Booked',     classes: 'bg-slate-100 text-slate-500 border border-slate-200' },
};

export default function StatusBadge({ status }) {
  const cfg = STATUS_CONFIG[status] || { label: status, classes: 'bg-slate-100 text-slate-600 border border-slate-200' };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${cfg.classes}`}>
      {cfg.label}
    </span>
  );
}
