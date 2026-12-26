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
  not_started: { label: 'Not started', cls: 'border-line bg-white text-ink' },
  in_progress: { label: 'In progress', cls: 'border-[#cde0ef] bg-[#dbe9f4] text-[#164d6f]' },
  done: { label: 'Done', cls: 'border-[#c7dcc6] bg-[#d7e6d6] text-[#1c3f1a]' },
  late: { label: 'Done late', cls: 'border-[#fbe8cd] bg-[#fcefdc] text-[#7d5a29]' },
  missed: { label: 'Missed', cls: 'border-[#efc1bc] bg-[#f4d6d2] text-[#691911]' },
};

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.not_started;
  return <span className={cx('inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-semibold', s.cls)}>{s.label}</span>;
}

export const ACTIVITY_LABEL: Record<string, string> = {
  quiz: 'Quiz', assignment: 'Assignment', reading: 'Reading', attendance: 'Attendance',
};
