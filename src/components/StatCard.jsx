import React from 'react';

/**
 * StatCard – dashboard KPI card
 * Props: title, value, subtitle, icon (React node), color ('blue'|'green'|'orange'|'purple'|'red')
 */
const COLOR_MAP = {
  blue:   { bg: 'bg-blue-50',   icon: 'bg-blue-100 text-blue-600',   value: 'text-blue-700' },
  green:  { bg: 'bg-emerald-50',icon: 'bg-emerald-100 text-emerald-600', value: 'text-emerald-700' },
  orange: { bg: 'bg-orange-50', icon: 'bg-orange-100 text-orange-600',value: 'text-orange-700' },
  purple: { bg: 'bg-purple-50', icon: 'bg-purple-100 text-purple-600',value: 'text-purple-700' },
  red:    { bg: 'bg-red-50',    icon: 'bg-red-100 text-red-600',    value: 'text-red-700' },
  navy:   { bg: 'bg-navy-50',   icon: 'bg-navy-100 text-navy-600',   value: 'text-navy-700' },
};

export default function StatCard({ title, value, subtitle, icon, color = 'blue', onClick }) {
  const c = COLOR_MAP[color] || COLOR_MAP.blue;
  return (
    <div
      className={`stat-card card p-5 flex items-start gap-4 ${onClick ? 'cursor-pointer hover:shadow-md transition-shadow' : ''}`}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={onClick ? (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      } : undefined}
    >
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${c.icon}`}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">{title}</p>
        <p className={`text-2xl font-bold mt-0.5 ${c.value}`}>{value}</p>
        {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
      </div>
    </div>
  );
}
