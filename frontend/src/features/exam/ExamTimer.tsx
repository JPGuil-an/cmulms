import { useEffect, useRef, useState } from 'react';
import { useServerClock } from '@/hooks/useServerClock';
import { formatRemaining } from '@/lib/time';
import { cx } from '@/components/ui';

/**
 * Cosmetic countdown to the server's ends_at, using the server clock offset (re-synced on every
 * autosave). The server enforces the real deadline. Announces 5 and 1 minute warnings.
 */
export function ExamTimer({ endsAt, onExpired }: { endsAt: string; onExpired: () => void }) {
  const now = useServerClock(1000);
  const left = new Date(endsAt).getTime() - now;
  const [announce, setAnnounce] = useState('');
  const fired = useRef(new Set<string>());

  useEffect(() => {
    const mark = (key: string, text: string) => {
      if (!fired.current.has(key)) { fired.current.add(key); setAnnounce(text); }
    };
    if (left <= 60_000 && left > 0) mark('1', 'One minute left.');
    else if (left <= 300_000 && left > 60_000) mark('5', 'Five minutes left.');
    if (left <= 0) mark('0', 'Time is up.');
  }, [left]);

  const expired = left <= 0;
  useEffect(() => { if (expired) onExpired(); }, [expired]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={cx('rounded-md px-3 py-1.5 font-mono text-lg font-semibold tabular-nums',
      left <= 60_000 ? 'bg-red-100 text-red-800' : left <= 300_000 ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-800')}>
      <span className="sr-only">Time left: </span>{expired ? '0m 00s' : formatRemaining(left)}
      <span className="sr-only" role="status" aria-live="assertive">{announce}</span>
    </div>
  );
}
