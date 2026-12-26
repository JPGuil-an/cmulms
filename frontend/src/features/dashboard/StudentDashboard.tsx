import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { activitiesApi } from '@/api/activities';
import type { DashboardGroup, DashboardItem, StudentDashboard as Data } from '@/api/types';
import { ActivityIcon } from '@/components/ActivityIcon';
import { ACTIVITY_LABEL, Countdown, StatusBadge } from '@/components/Countdown';
import { toast } from '@/components/toast';
import { Block, Button, EmptyState, Select } from '@/components/ui';
import { formatDateTime, formatDayHeading, formatTime } from '@/lib/time';

const GROUPS: { key: DashboardGroup; title: string; empty: string; tone: string }[] = [
  { key: 'overdue', title: 'Overdue', empty: 'Nothing overdue.', tone: 'text-[#ca3120]' },
  { key: 'due_soon', title: 'Due soon', empty: 'Nothing due in the next few days.', tone: 'text-[#b05e00]' },
  { key: 'upcoming', title: 'Upcoming', empty: 'Nothing upcoming.', tone: 'text-ink' },
  { key: 'completed', title: 'Completed', empty: 'Nothing completed yet.', tone: 'text-[#357a32]' },
];

export const DASHBOARD_KEY = ['me', 'dashboard'] as const;

export function itemLink(i: DashboardItem) {
  if (i.ref?.type === 'post') return `/courses/${i.course.id}#post-${i.ref.id}`;
  if (i.ref?.type === 'quiz') return `/courses/${i.course.id}/quizzes/${i.ref.id}`;
  if (i.ref?.type === 'assignment') return `/courses/${i.course.id}/assignments/${i.ref.id}`;
  if (i.ref?.type === 'attendancesession') return `/courses/${i.course.id}/attendance/${i.ref.id}`;
  return `/courses/${i.course.id}?tab=activities`;
}

const ACTION: Record<string, string> = { quiz: 'Attempt quiz', assignment: 'Add submission', attendance: 'Check in' };
const DUE_VERB: Record<string, string> = { quiz: 'closes', assignment: 'is due', reading: 'is due', attendance: 'closes' };

/** The student's to-dos as a Moodle-style Timeline block: grouped by status, then by day. */
export function StudentDashboard({ data }: { data: Data }) {
  const [show, setShow] = useState<'all' | DashboardGroup>('all');
  const total = data.counts.overdue + data.counts.due_soon + data.counts.upcoming;
  const groups = show === 'all' ? GROUPS : GROUPS.filter((g) => g.key === show);

  return (
    <Block title="Timeline" actions={
      <label className="flex items-center gap-2 text-sm">
        <span className="sr-only">Show</span>
        <Select value={show} onChange={(e) => setShow(e.target.value as typeof show)} className="w-auto py-1">
          <option value="all">All</option>
          {GROUPS.map((g) => <option key={g.key} value={g.key}>{g.title} ({data.counts[g.key]})</option>)}
        </Select>
      </label>
    }>
      <p className="mb-4 text-[0.95rem] text-slate-600" aria-live="polite">
        {total === 0 ? 'You are all caught up.' : `${total} to-do${total === 1 ? '' : 's'}`}
        {data.counts.overdue > 0 && <span className="font-semibold text-[#ca3120]"> · {data.counts.overdue} overdue</span>}
      </p>
      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.key} aria-labelledby={`grp-${g.key}`}>
            <h3 id={`grp-${g.key}`} className={`mb-2 flex items-center gap-2 text-[1.05rem] font-bold ${g.tone}`}>
              {g.title} <span className="rounded bg-[#e9ecef] px-1.5 text-xs font-semibold text-ink">{data.counts[g.key]}</span>
            </h3>
            {data.groups[g.key].length
              ? <DayList items={data.groups[g.key]} />
              : <p className="border-t border-line pt-3 text-[0.95rem] text-slate-500">{g.empty}</p>}
          </section>
        ))}
      </div>
    </Block>
  );
}

/** Items under day headings ("Monday, 1 February 2027"), like Moodle's timeline. */
function DayList({ items }: { items: DashboardItem[] }) {
  const days: { label: string; items: DashboardItem[] }[] = [];
  for (const i of items) {
    const label = i.due_at ? formatDayHeading(i.due_at) : 'No due date';
    const last = days[days.length - 1];
    if (last?.label === label) last.items.push(i);
    else days.push({ label, items: [i] });
  }
  return (
    <div>
      {days.map((d) => (
        <div key={d.label}>
          <p className="border-t border-line bg-[#f8f9fa] px-2 py-1.5 text-sm font-semibold text-ink">{d.label}</p>
          <ul>{d.items.map((i) => <TodoRow key={i.id} item={i} />)}</ul>
        </div>
      ))}
    </div>
  );
}

function TodoRow({ item: i }: { item: DashboardItem }) {
  const qc = useQueryClient();
  const done = i.status === 'done' || i.status === 'late';
  const mark = useMutation({
    mutationFn: () => activitiesApi.setProgress(i.id, done ? 'not_started' : 'done'),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: DASHBOARD_KEY });
      qc.invalidateQueries({ queryKey: ['activities', i.course.id] });
      qc.invalidateQueries({ queryKey: ['posts', i.course.id] });
      toast.success(r.status === 'late' ? 'Marked done (after the due date).' : r.status === 'done' ? 'Marked done.' : 'Marked not done.');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line px-2 py-3">
      <span className="hidden w-11 shrink-0 text-sm tabular-nums text-slate-600 sm:inline">{i.due_at ? formatTime(i.due_at) : ''}</span>
      <ActivityIcon type={i.type} />
      <div className="min-w-0 flex-1">
        <Link to={itemLink(i)} className="font-semibold text-brand-600 hover:underline">{i.title}</Link>
        <p className="text-sm text-slate-600">
          {ACTIVITY_LABEL[i.type]} {i.due_at ? DUE_VERB[i.type] ?? 'is due' : ''} · {i.course.code}
          {i.time_limit_minutes ? <> · Time limit {i.time_limit_minutes} min</> : null}
          {done && i.completed_at && <> · Completed {formatDateTime(i.completed_at)}</>}
        </p>
      </div>
      <div className="flex w-full items-center justify-end gap-3 sm:w-auto">
        {!done && i.due_at && <Countdown dueAt={i.due_at} className="text-sm" />}
        <StatusBadge status={i.status} />
        {i.type === 'reading' ? (
          <Button size="sm" variant={done ? 'ghost' : 'secondary'} loading={mark.isPending} onClick={() => mark.mutate()}>
            {done ? 'Undo' : 'Mark done'}
          </Button>
        ) : !done && ACTION[i.type] && i.status !== 'missed' ? (
          <Link to={itemLink(i)} className="rounded-lg border border-brand-600 px-2.5 py-1 text-sm text-brand-600 hover:bg-brand-600 hover:text-white" aria-label={`${ACTION[i.type]}: ${i.title}`}>
            {ACTION[i.type]}
          </Link>
        ) : null}
      </div>
    </li>
  );
}

export function NoCourses() {
  return <EmptyState title="No courses yet">When your teacher enrolls you in a course, its to-dos appear here.</EmptyState>;
}
