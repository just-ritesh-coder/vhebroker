import React from 'react';

/**
 * PageHeader – consistent title + subtitle + optional right-side actions
 * Props: title, subtitle, actions (React node)
 */
export default function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="page-heading flex items-start justify-between mb-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800 leading-tight">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions flex items-center gap-2 flex-shrink-0 ml-4">{actions}</div>}
    </div>
  );
}
