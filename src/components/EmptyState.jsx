import React from 'react';
import { PackageOpen } from 'lucide-react';

/**
 * EmptyState – shown when tables/lists have no records
 * Props: icon, title, description, action (React node)
 */
export default function EmptyState({ icon, title = 'No records found', description, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mb-4 text-slate-400">
        {icon || <PackageOpen className="w-7 h-7" />}
      </div>
      <h3 className="text-sm font-semibold text-slate-700 mb-1">{title}</h3>
      {description && <p className="text-xs text-slate-400 max-w-xs">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
