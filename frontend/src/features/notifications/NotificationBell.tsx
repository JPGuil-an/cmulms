import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { notificationsApi } from '@/api/notifications';
import type { AppNotification } from '@/api/types';
import { Spinner, cx } from '@/components/ui';
import { useServerClock } from '@/hooks/useServerClock';
import { relativeTime } from '@/lib/time';

const KEY = ['me', 'notifications'];
const ICON: Record<string, string> = { announcement: '📢', material: '📄', activity: '📝', deadline: '⏰', attendance: '🙋' };

/** In-app notifications. Polls every minute; opening a notification marks it read and follows its link. */
export function NotificationBell() {
  const qc = useQueryClient();
  const nav = useNavigate();
  const now = useServerClock(60_000);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const q = useQuery({ queryKey: KEY, queryFn: () => notificationsApi.list(), refetchInterval: 60_000 });
  const unread = q.data?.meta.unread_count ?? 0;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const readAll = useMutation({ mutationFn: notificationsApi.readAll, onSuccess: () => qc.invalidateQueries({ queryKey: KEY }) });
  const openOne = async (n: AppNotification) => {
    setOpen(false);
    if (!n.read_at) notificationsApi.read(n.id).then(() => qc.invalidateQueries({ queryKey: KEY })).catch(() => {});
    nav(n.data.url);
  };

  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        className="relative rounded-full p-2 text-slate-700 hover:bg-slate-100">
        <span aria-hidden="true">🔔</span>
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-[1.25rem] rounded-full bg-red-600 px-1 text-center text-xs font-semibold text-white">{unread > 99 ? '99+' : unread}</span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg bg-white shadow-lg ring-1 ring-slate-200">
          <div className="flex items-center justify-between border-b px-4 py-2">
            <p className="font-semibold">Notifications</p>
            {unread > 0 && <button type="button" className="text-xs font-medium text-brand-700 hover:underline" onClick={() => readAll.mutate()}>Mark all read</button>}
          </div>
          {q.isLoading ? <div className="flex justify-center p-6"><Spinner /></div> : q.data?.data.length ? (
            <ul className="max-h-96 divide-y overflow-y-auto">
              {q.data.data.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => openOne(n)} className={cx('flex w-full gap-3 px-4 py-3 text-left text-sm hover:bg-slate-50', !n.read_at && 'bg-brand-50/60')}>
                    <span aria-hidden="true">{ICON[n.data.kind] ?? '•'}</span>
                    <span className="min-w-0 flex-1">
                      <span className={cx('block', !n.read_at && 'font-semibold')}>{n.data.title}</span>
                      <span className="block text-xs text-slate-500">{n.data.course_code} · {relativeTime(n.created_at, now)}{!n.read_at && <span className="sr-only"> (unread)</span>}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="p-6 text-center text-sm text-slate-500">No notifications yet.</p>}
        </div>
      )}
    </div>
  );
}
