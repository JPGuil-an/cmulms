import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { activitiesApi } from '@/api/activities';
import type { DashboardGroup, DashboardItem, StudentDashboard as Data } from '@/api/types';
import { ACTIVITY_LABEL, Countdown, StatusBadge } from '@/components/Countdown';
import { toast } from '@/components/toast';
import { Button, Card, EmptyState, cx } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

const GROUPS: { key: DashboardGroup; title: string; empty: string; tone: string }[] = [
  { key: 'overdue', title: 'Overdue', empty: 'Nothing overdue.', tone: 'border-red-500' },
  { key: 'due_soon', title: 'Due soon', empty: 'Nothing due in the next few days.', tone: 'border-amber-500' },
  { key: 'upcoming', title: 'Upcoming', empty: 'Nothing upcoming.', tone: 'border-sky-500' },
  { key: 'completed', title: 'Completed', empty: 'Nothing completed yet.', tone: 'border-green-600' },
];

export const DASHBOARD_KEY = ['me', 'dashboard'] as const;

export function itemLink(i: DashboardItem) {
  if (i.ref?.type === 'post') return `/courses/${i.course.id}#post-${i.ref.id}`;
  if (i.ref?.type === 'quiz') return `/courses/${i.course.id}/quizzes/${i.ref.id}`;
  if (i.ref?.type === 'attendancesession') return `/courses/${i.course.id}/attendance/${i.ref.id}`;
  return `/courses/${i.course.id}?tab=activities`;
}

export function StudentDashboard({ data }: { data: Data }) {
  const total = data.counts.overdue + data.counts.due_soon + data.counts.upcoming;
  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-600" aria-live="polite">
        {total === 0 ? 'You are all caught up.' : `${total} to-do${total === 1 ? '' : 's'}`}
        {data.counts.overdue > 0 && <span className="font-medium text-red-700"> · {data.counts.overdue} overdue</span>}
      </p>
      {GROUPS.map((g) => (
        <section key={g.key} aria-labelledby={`grp-${g.key}`}>
          <h2 id={`grp-${g.key}`} className="mb-2 flex items-center gap-2 text-lg font-semibold">
            {g.title} <span className="rounded-full bg-slate-100 px-2 text-sm font-medium text-slate-600">{data.counts[g.key]}</span>
          </h2>
          {data.groups[g.key].length ? (
            <ul className="space-y-2">
              {data.groups[g.key].map((i) => <TodoRow key={i.id} item={i} tone={g.tone} />)}
            </ul>
          ) : <p className="text-sm text-slate-500">{g.empty}</p>}
        </section>
      ))}
    </div>
  );
}

function TodoRow({ item: i, tone }: { item: DashboardItem; tone: string }) {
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
    <li>
      <Card className={cx('flex flex-wrap items-center gap-x-4 gap-y-2 border-l-4 p-3 sm:p-4', tone)}>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {ACTIVITY_LABEL[i.type]} · {i.course.code}
          </p>
          <Link to={itemLink(i)} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">{i.title}</Link>
          <p className="mt-0.5 text-sm text-slate-600">
            {i.due_at ? <>Due {formatDateTime(i.due_at)}</> : 'No due date'}
            {i.time_limit_minutes ? <> · Time limit {i.time_limit_minutes} min</> : null}
            {done && i.completed_at && <> · Completed {formatDateTime(i.completed_at)}</>}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {!done && i.due_at && <Countdown dueAt={i.due_at} className="text-sm font-medium" />}
          <StatusBadge status={i.status} />
          {i.type === 'reading' && (
            <Button size="sm" variant={done ? 'ghost' : 'secondary'} loading={mark.isPending} onClick={() => mark.mutate()}>
              {done ? 'Undo' : 'Mark done'}
            </Button>
          )}
        </div>
      </Card>
    </li>
  );
}

export function NoCourses() {
  return <EmptyState title="No courses yet">When your teacher enrolls you in a course, its to-dos appear here.</EmptyState>;
}
