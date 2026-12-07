import React, { useEffect } from 'react';
import { CheckCircle, XCircle, AlertCircle, Info, X } from 'lucide-react';

const ICONS = {
  success: { icon: CheckCircle, classes: 'bg-emerald-50 border-emerald-200 text-emerald-800', iconClass: 'text-emerald-500' },
  error:   { icon: XCircle,     classes: 'bg-red-50 border-red-200 text-red-800',           iconClass: 'text-red-500' },
  warning: { icon: AlertCircle, classes: 'bg-yellow-50 border-yellow-200 text-yellow-800',  iconClass: 'text-yellow-500' },
  info:    { icon: Info,        classes: 'bg-blue-50 border-blue-200 text-blue-800',        iconClass: 'text-blue-500' },
};

/**
 * Toast – single notification banner
 * Props: id, type, message, onClose, duration (ms)
 */
export function Toast({ id, type = 'info', message, onClose, duration = 3500 }) {
  const cfg = ICONS[type] || ICONS.info;
  const Icon = cfg.icon;

  useEffect(() => {
    const t = setTimeout(() => onClose(id), duration);
    return () => clearTimeout(t);
  }, [id, duration, onClose]);

  return (
    <div className={`toast-message flex items-start gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm min-w-[280px] max-w-sm ${cfg.classes}`}>
      <Icon className={`w-4 h-4 mt-0.5 flex-shrink-0 ${cfg.iconClass}`} />
      <span className="flex-1">{message}</span>
      <button onClick={() => onClose(id)} aria-label="Dismiss message" className="flex-shrink-0 opacity-60 hover:opacity-100 transition-opacity">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

/**
 * ToastContainer – renders all active toasts
 * Props: toasts (array), onClose
 */
export function ToastContainer({ toasts, onClose }) {
  return (
    <div className="toast-stack fixed bottom-5 right-5 z-[100] flex flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <Toast key={t.id} {...t} onClose={onClose} />
      ))}
    </div>
  );
}
