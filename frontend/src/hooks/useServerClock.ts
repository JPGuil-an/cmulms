import { useEffect, useState } from 'react';
import { useServerClockStore } from '@/lib/serverClock';

/** Re-renders every `tickMs` with the current server time (ms). */
export function useServerClock(tickMs = 1000): number {
  const offset = useServerClockStore((s) => s.offsetMs);
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    setNow(Date.now() + offset);
    const t = setInterval(() => setNow(Date.now() + offset), tickMs);
    return () => clearInterval(t);
  }, [offset, tickMs]);
  return now;
}
