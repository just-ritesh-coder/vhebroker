import { useRef } from 'react';

export default function usePullToRefresh(refresh, disabled) {
  const start = useRef(null);

  return {
    onTouchStart(event) {
      start.current = null;
      if (disabled || event.touches.length !== 1 || event.target.closest('input, select, textarea, [role="dialog"]')) return;
      const scroller = event.currentTarget.closest('main');
      if (scroller?.scrollTop !== 0) return;
      const { clientX, clientY } = event.touches[0];
      start.current = { clientX, clientY };
    },
    onTouchEnd(event) {
      if (!start.current) return;
      const initial = start.current;
      start.current = null;
      if (disabled || event.touches.length || event.currentTarget.closest('main')?.scrollTop !== 0) return;
      const { clientX, clientY } = event.changedTouches[0];
      const vertical = clientY - initial.clientY;
      if (vertical >= 72 && vertical > Math.abs(clientX - initial.clientX) * 2) void refresh();
    },
    onTouchCancel() {
      start.current = null;
    },
  };
}
