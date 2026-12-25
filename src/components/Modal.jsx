import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Reusable Modal
 * Props: isOpen, onClose, title, size ('sm'|'md'|'lg'|'xl'), children
 */
export default function Modal({ isOpen, onClose, title, size = 'md', children }) {
  const titleId = useId();
  const panelRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement;
    const panel = panelRef.current;
    const previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      if (opener?.isConnected && (panel.contains(document.activeElement) || document.activeElement === document.body)) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const sizeClasses = {
    sm: 'max-w-sm',
    md: 'max-w-lg',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
    wide: 'max-w-6xl',
  };

  function handleKeyDown(event) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
    }
    if (event.key !== 'Tab') return;
    const tabStops = Array.from(panelRef.current.querySelectorAll(
      'a[href], button, input, select, textarea, [tabindex]'
    )).filter((element) => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length);
    const first = tabStops[0];
    const last = tabStops[tabStops.length - 1];
    const active = document.activeElement;
    if (!first || active === panelRef.current || active === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  return (
    <div className="modal-overlay fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]"
        onClick={onClose}
      />
      {/* Panel */}
      <div
        ref={panelRef}
        role="dialog"
        data-size={size}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className={`modal-panel relative bg-white rounded-xl shadow-xl w-full ${sizeClasses[size]} max-h-[90vh] flex flex-col focus:outline-none`}
      >
        {/* Header */}
        <div className="modal-header flex items-center justify-between px-6 py-4 border-b border-slate-200 flex-shrink-0">
          <h2 id={titleId} className="text-base font-semibold text-slate-800">{title}</h2>
          <button
            onClick={onClose}
            type="button"
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {/* Body */}
        <div className="modal-body overflow-y-auto flex-1 min-h-0">
          {children}
        </div>
      </div>
    </div>
  );
}
