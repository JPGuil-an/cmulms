import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { activitiesApi } from '@/api/activities';
import type { Course } from '@/api/types';
import { ActivityIcon } from '@/components/ActivityIcon';
import { ACTIVITY_LABEL, Countdown, StatusBadge } from '@/components/Countdown';
import { Alert, EmptyState, PageLoader } from '@/components/ui';
import { activityHref } from '@/features/courses/CourseIndex';
import { formatDateTime } from '@/lib/time';

/** Activities as Moodle-style rows: purpose icon, type, name, dates, and completion on the right. */
export function CourseActivities({ course }: { course: Course }) {
  const q = useQuery({ queryKey: ['activities', course.id], queryFn: () => activitiesApi.forCourse(course.id) });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const items = q.data ?? [];
  const students = course.students_count ?? 0;
  if (!items.length) return <EmptyState title="No activities yet" />;

  return (
    <ul className="space-y-3">
      {items.map((a) => {
        const done = a.my_status === 'done' || a.my_status === 'late';
        const href = activityHref(course.id, a);
        return (
          <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-white p-4">
            <ActivityIcon type={a.type} />
            <div className="min-w-0 flex-1">
              <p className="text-xs uppercase tracking-wide text-slate-600">{ACTIVITY_LABEL[a.type]}</p>
              {href ? <Link to={href} className="font-semibold hover:underline">{a.title}</Link> : <span className="font-semibold">{a.title}</span>}
              {a.visible_at && new Date(a.visible_at) > new Date() && course.can.manage && <span className="ml-2 text-xs text-slate-500">(visible {formatDateTime(a.visible_at)})</span>}
              <p className="mt-0.5 text-sm text-slate-600">
                {a.opens_at && <><strong className="font-semibold">Opens:</strong> {formatDateTime(a.opens_at)} </>}
                {a.due_at ? <><strong className="font-semibold">Due:</strong> {formatDateTime(a.due_at)}</> : 'No due date'}
                {a.due_at && !done && <> · <Countdown dueAt={a.due_at} /></>}
              </p>
            </div>
            <div>
              {course.can.manage
                ? <span className="text-sm tabular-nums text-slate-600">{a.completed_count ?? 0} / {students} completed</span>
                : <StatusBadge status={a.my_status === 'not_started' && a.due_at && new Date(a.due_at) < new Date() ? 'missed' : a.my_status ?? 'not_started'} />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
