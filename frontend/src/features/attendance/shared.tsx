import type { AttendanceSession } from '@/api/types';
import { cx } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

const STATUS: Record<string, { label: string; cls: string }> = {
  present: { label: 'Present', cls: 'bg-green-100 text-green-800' },
  late: { label: 'Late', cls: 'bg-amber-100 text-amber-900' },
  absent: { label: 'Absent', cls: 'bg-red-100 text-red-800' },
  excused: { label: 'Excused', cls: 'bg-sky-100 text-sky-800' },
  pending: { label: 'Not checked in', cls: 'bg-slate-100 text-slate-700' },
};

export function AttendanceBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.pending;
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', s.cls)}>{s.label}</span>;
}

const STATE: Record<AttendanceSession['state'], { label: string; cls: string }> = {
  upcoming: { label: 'Upcoming', cls: 'bg-slate-100 text-slate-700' },
  open: { label: 'Open now', cls: 'bg-green-100 text-green-800' },
  closed: { label: 'Closed', cls: 'bg-slate-200 text-slate-700' },
};

export function StateBadge({ state }: { state: AttendanceSession['state'] }) {
  const s = STATE[state];
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', s.cls)}>{s.label}</span>;
}

export function windowLabel(s: Pick<AttendanceSession, 'opens_at' | 'closes_at' | 'late_after'>) {
  return `${formatDateTime(s.opens_at)} – ${formatDateTime(s.closes_at)}`;
}

export const sessionPath = (s: Pick<AttendanceSession, 'course_id' | 'id'>) => `/courses/${s.course_id}/attendance/${s.id}`;
