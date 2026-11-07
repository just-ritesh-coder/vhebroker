import React from 'react';

/**
 * FormInput – labeled text/number/date/tel/email input
 * Props: label, id, required, error, ...inputProps
 */
export function FormInput({ label, id, required, error, className = '', ...props }) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="form-label">
          {label}{required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <input
        id={id}
        className={`form-input ${error ? 'border-red-400 focus:ring-red-400' : ''}`}
        {...props}
      />
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  );
}

/**
 * FormSelect – labeled <select>
 * Props: label, id, required, error, options (array of {value,label}), ...selectProps
 */
export function FormSelect({ label, id, required, error, options = [], placeholder, className = '', ...props }) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="form-label">
          {label}{required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <select
        id={id}
        className={`form-select ${error ? 'border-red-400 focus:ring-red-400' : ''}`}
        {...props}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  );
}

/**
 * FormTextarea – labeled textarea
 */
export function FormTextarea({ label, id, required, error, rows = 3, className = '', ...props }) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="form-label">
          {label}{required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <textarea
        id={id}
        rows={rows}
        className={`form-textarea ${error ? 'border-red-400 focus:ring-red-400' : ''}`}
        {...props}
      />
      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}
    </div>
  );
}
