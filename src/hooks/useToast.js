import { useState, useCallback } from 'react';

let nextId = 1;

/**
 * useToast – manages a list of toast notifications
 * Returns: { toasts, showToast, removeToast }
 * Usage: const { toasts, showToast, removeToast } = useToast()
 *        showToast('Saved!', 'success')
 */
export default function useToast() {
  const [toasts, setToasts] = useState([]);

  const showToast = useCallback((message, type = 'info', duration = 3500) => {
    const id = nextId++;
    setToasts((prev) => [...prev, { id, message, type, duration }]);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { toasts, showToast, removeToast };
}
