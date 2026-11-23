import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * The phone's own clock (its time zone, its time), re-rendered on each new minute
 * and whenever the app comes back to the foreground — so the header never shows a
 * stale or hard-coded time.
 */
export function usePhoneClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer;
    const tick = () => {
      const d = new Date();
      setNow(d);
      // wake exactly at the next minute boundary
      timer = setTimeout(tick, 60000 - (d.getSeconds() * 1000 + d.getMilliseconds()) + 20);
    };
    tick();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        clearTimeout(timer);
        tick();
      }
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, []);
  return now;
}

export { formatClock, greetingKey } from '../agri/clock';
