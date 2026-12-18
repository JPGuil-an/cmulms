import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { AttendanceSession } from '@/api/types';
import { Button } from '@/components/ui';
import { useServerClock } from '@/hooks/useServerClock';
import { formatRemaining } from '@/lib/time';

/** The access code for the teacher to show in class. Refreshes itself when a rotating code changes. */
export function CodeDisplay({ session, onRegenerate, regenerating }: {
  session: AttendanceSession; onRegenerate: () => void; regenerating: boolean;
}) {
  const qc = useQueryClient();
  const [projecting, setProjecting] = useState(false);
  const now = useServerClock(1000);
  const code = session.code;
  const expires = code?.expires_at ? new Date(code.expires_at).getTime() : null;
  const left = expires ? expires - now : null;

  useEffect(() => {
    if (left !== null && left <= 0) qc.invalidateQueries({ queryKey: ['attendance', 'session', session.id] });
  }, [left !== null && left <= 0, qc, session.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!projecting) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setProjecting(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [projecting]);

  if (!code) return null;
  const spaced = `${code.value.slice(0, 3)} ${code.value.slice(3)}`;
  const changes = left !== null ? (left > 0 ? `New code in ${formatRemaining(left)}` : 'Updating…') : null;

  return (
    <div className="rounded-lg bg-white p-5 ring-1 ring-slate-200">
      <p className="text-sm font-medium text-slate-600">Access code</p>
      <p className="mt-1 font-mono text-5xl font-bold tracking-widest text-slate-900" aria-label={`Access code ${code.value.split('').join(' ')}`}>{spaced}</p>
      {changes && <p className="mt-1 text-sm tabular-nums text-slate-600" aria-live="off">{changes}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setProjecting(true)}>Show full screen</Button>
        <Button size="sm" variant="secondary" loading={regenerating} onClick={onRegenerate}>New code</Button>
      </div>
      {projecting && (
        <div role="dialog" aria-modal="true" aria-label="Access code, full screen"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 text-white" onClick={() => setProjecting(false)}>
          <p className="text-2xl text-slate-300">{session.title} · Attendance code</p>
          <p className="my-6 font-mono text-[18vw] font-bold leading-none tracking-widest">{spaced}</p>
          {changes && <p className="text-3xl tabular-nums text-slate-300">{changes}</p>}
          <p className="mt-10 text-sm text-slate-500">Click or press Esc to close</p>
        </div>
      )}
    </div>
  );
}
