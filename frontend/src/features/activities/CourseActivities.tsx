import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { activitiesApi } from '@/api/activities';
import type { Course } from '@/api/types';
import { ACTIVITY_LABEL, Countdown, StatusBadge } from '@/components/Countdown';
import { Alert, PageLoader, Table, Td } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

export function CourseActivities({ course }: { course: Course }) {
  const q = useQuery({ queryKey: ['activities', course.id], queryFn: () => activitiesApi.forCourse(course.id) });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const items = q.data ?? [];
  const students = course.students_count ?? 0;

  return (
    <Table head={['Activity', 'Due', course.can.manage ? 'Completed' : 'Status']}
      empty={items.length ? undefined : <p className="p-6 text-center text-sm text-slate-500">No activities yet.</p>}>
      {items.map((a) => {
        const done = a.my_status === 'done' || a.my_status === 'late';
        return (
          <tr key={a.id}>
            <Td>
              <span className="text-xs uppercase text-slate-500">{ACTIVITY_LABEL[a.type]}</span><br />
              {a.ref?.type === 'post' ? <Link to={`/courses/${course.id}#post-${a.ref.id}`} className="font-medium hover:underline">{a.title}</Link>
                : a.ref?.type === 'quiz' ? <Link to={`/courses/${course.id}/quizzes/${a.ref.id}`} className="font-medium hover:underline">{a.title}</Link>
                : a.ref?.type === 'attendancesession' ? <Link to={`/courses/${course.id}/attendance/${a.ref.id}`} className="font-medium hover:underline">{a.title}</Link>
                : <span className="font-medium">{a.title}</span>}
              {a.visible_at && new Date(a.visible_at) > new Date() && course.can.manage && <span className="ml-2 text-xs text-slate-500">(visible {formatDateTime(a.visible_at)})</span>}
            </Td>
            <Td>{a.due_at ? <>{formatDateTime(a.due_at)}{!done && <><br /><Countdown dueAt={a.due_at} className="text-xs" /></>}</> : '—'}</Td>
            <Td>
              {course.can.manage
                ? <span className="tabular-nums">{a.completed_count ?? 0} / {students}</span>
                : <StatusBadge status={a.my_status === 'not_started' && a.due_at && new Date(a.due_at) < new Date() ? 'missed' : a.my_status ?? 'not_started'} />}
            </Td>
          </tr>
        );
      })}
    </Table>
  );
}
