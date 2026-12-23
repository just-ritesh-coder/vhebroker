import React, { useState, useRef, useEffect, useMemo } from 'react';
import { MapPin, X } from 'lucide-react';
import { INDIAN_LOCATIONS } from '../data/sampleData';
import { INDIA_DISTRICT_LOCATIONS } from '../data/indiaDistrictLocations.mjs';
import { scheduleLocationSearch, searchIndianLocations } from '../utils/locationSearch.mjs';

const EMPTY_EXTRA_PLACES = Object.freeze([]);

/**
 * CityAutocomplete
 * Allows free-form typing of any city/state/hub in India
 * with instant auto-suggestions matching city or state names.
 */
export default function CityAutocomplete({
  id,
  label,
  value = '',
  onChange,
  placeholder = 'Type city or state...',
  required = false,
  error = '',
  className = '',
  extraPlaces = EMPTY_EXTRA_PLACES,
  minChars = 0,
  debounceMs = 0,
  disabled = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [searchValue, setSearchValue] = useState(value || '');
  const wrapperRef = useRef(null);
  const inputRef = useRef(null);

  // Combine static locations with any extra dynamic places
  const allLocations = useMemo(() => {
    const list = [...INDIAN_LOCATIONS, ...INDIA_DISTRICT_LOCATIONS, { city: 'Bengaluru', state: 'Karnataka' }];
    if (Array.isArray(extraPlaces) && extraPlaces.length > 0) {
      const existing = new Set(list.map((l) => l.city.toLowerCase()));
      extraPlaces.forEach((p) => {
        const cityName = typeof p === 'string' ? p : p?.city;
        const stateName = typeof p === 'object' ? p?.state : '';
        if (cityName && !existing.has(cityName.toLowerCase())) {
          existing.add(cityName.toLowerCase());
          list.push({ city: cityName, state: stateName || 'Hub / Corridor' });
        }
      });
    }
    return list;
  }, [extraPlaces]);

  useEffect(() => {
    if (debounceMs <= 0) {
      setSearchValue(value || '');
      return undefined;
    }
    return scheduleLocationSearch(value, debounceMs, setSearchValue);
  }, [value, debounceMs]);

  const suggestions = useMemo(() => {
    const q = (searchValue || '').trim();
    if (!q && minChars === 0) {
      // Existing callers may show popular hubs before typing.
      return allLocations.slice(0, 8);
    }
    return searchIndianLocations(allLocations, q, minChars, 8);
  }, [searchValue, allLocations, minChars]);

  // Close popup on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function handleSelect(city) {
    setSearchValue(city);
    if (onChange) {
      // Support both direct string and synthetic event shape
      onChange(city);
    }
    setIsOpen(false);
    setHighlightIndex(-1);
  }

  function handleKeyDown(e) {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setIsOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter') {
      if (highlightIndex >= 0 && highlightIndex < suggestions.length) {
        e.preventDefault();
        handleSelect(suggestions[highlightIndex].city);
      } else {
        setIsOpen(false);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  }

  return (
    <div className={`relative ${className}`} ref={wrapperRef}>
      {label && (
        <label htmlFor={id} className="form-label block text-xs font-semibold text-slate-700 mb-1">
          {label}{required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}

      <div className="relative">
        <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          id={id}
          type="text"
          disabled={disabled}
          value={value || ''}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen && suggestions.length > 0}
          aria-controls={`${id}-suggestions`}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setSearchValue(e.target.value);
            if (onChange) onChange(e.target.value);
            setIsOpen(true);
            setHighlightIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          className={`city-input form-input w-full pl-9 pr-8 text-xs py-2 bg-white border rounded-lg focus:outline-none focus:ring-1 focus:ring-navy-600 transition-colors ${
            error ? 'border-red-400 focus:ring-red-400' : 'border-slate-200'
          }`}
        />
        {value && (
          <button
            type="button"
            title="Clear"
            disabled={disabled}
            onClick={() => {
              if (onChange) onChange('');
              inputRef.current?.focus();
            }}
            className="field-clear absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {error && <p className="mt-1 text-xs text-red-500">{error}</p>}

      {/* Floating Auto-suggestions Dropdown */}
      {isOpen && (suggestions.length > 0 || (value.trim() && value.trim().length >= minChars)) && (
        <div id={`${id}-suggestions`} role="listbox" className="city-options absolute z-50 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-xl max-h-56 overflow-y-auto divide-y divide-slate-50 text-xs">
          {suggestions.length > 0 && <div className="px-3 py-1.5 bg-slate-50 text-[10px] uppercase font-bold text-slate-400 tracking-wider">
            {value.trim() ? 'Matching Indian Locations' : 'Major Transport Hubs'}
          </div>}
          {suggestions.length === 0 && <p className="px-3 py-2 text-slate-500">No saved location matches. Keep typing your custom place.</p>}
          {suggestions.map((loc, idx) => {
            const isHighlighted = idx === highlightIndex;
            return (
              <button
                key={`${loc.city}-${loc.state}-${idx}`}
                type="button"
                role="option"
                aria-selected={isHighlighted}
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                onClick={() => handleSelect(loc.city)}
                className={`w-full text-left px-3 py-2 flex items-center justify-between transition-colors ${
                  isHighlighted ? 'bg-navy-50 text-navy-900 font-semibold' : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  <MapPin className="w-3.5 h-3.5 text-navy-500 flex-shrink-0" />
                  <span className="font-medium text-slate-800">{loc.city}</span>
                </div>
                {loc.state && (
                  <span className="text-[10px] text-slate-400 font-normal ml-2 flex-shrink-0 bg-slate-100 px-1.5 py-0.5 rounded">
                    {loc.district ? `${loc.district} District, ${loc.state}` : loc.state}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

