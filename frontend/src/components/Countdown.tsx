import { useServerClock } from '@/hooks/useServerClock';
import { serverNow } from '@/lib/serverClock';
import { formatDateTime, formatRemaining, remainingLabel } from '@/lib/time';
import { cx } from './ui';

/**
 * Time left until `dueAt`, computed from the server clock offset (never the raw device clock).
 * Ticks every second under an hour, otherwise every 30 seconds.
 */
export function Countdown({ dueAt, className }: { dueAt: string; className?: string }) {
  const due = new Date(dueAt).getTime();
  const now = useServerClock(due - serverNow() < 3_600_000 ? 1000 : 30_000);
  const left = due - now;
  const overdue = left <= 0;

  return (
    <span
      className={cx('tabular-nums', overdue ? 'text-red-700' : left < 86_400_000 ? 'text-amber-700' : 'text-slate-600', className)}
      title={`Due ${formatDateTime(dueAt)}`}
      aria-label={overdue ? `Overdue, was due ${formatDateTime(dueAt)}` : `${remainingLabel(left)}, due ${formatDateTime(dueAt)}`}
    >
      {overdue ? 'Overdue' : `${formatRemaining(left)} left`}
    </span>
  );
}

const STATUS: Record<string, { label: string; cls: string }> = {
  not_started: { label: 'Not started', cls: 'bg-slate-100 text-slate-700' },
  in_progress: { label: 'In progress', cls: 'bg-sky-100 text-sky-800' },
  done: { label: 'Done', cls: 'bg-green-100 text-green-800' },
  late: { label: 'Done late', cls: 'bg-amber-100 text-amber-900' },
  missed: { label: 'Missed', cls: 'bg-red-100 text-red-800' },
};

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.not_started;
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', s.cls)}>{s.label}</span>;
}

export const ACTIVITY_LABEL: Record<string, string> = {
  quiz: 'Quiz', assignment: 'Assignment', reading: 'Reading', attendance: 'Attendance',
};
