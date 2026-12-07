import { useEffect, useState } from 'react';
import { getOnline, watchOnline } from '../services/network.mjs';
import { watchAndroidApp } from '../services/platform.mjs';

export default function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    let active = true;
    let revision = 0;
    const stop = watchOnline(connected => {
      revision += 1;
      setOnline(connected);
    });
    async function refresh() {
      const current = ++revision;
      const connected = await getOnline();
      if (active && current === revision) setOnline(connected);
    }
    const stopResume = watchAndroidApp('resume', refresh);
    void refresh();
    return () => {
      active = false;
      stop();
      stopResume?.();
    };
  }, []);
  return online;
}
