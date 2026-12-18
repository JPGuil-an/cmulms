import { Link } from 'react-router-dom';
import type { StaffDashboard } from '@/api/types';
import { ACTIVITY_LABEL, Countdown } from '@/components/Countdown';
import { Card, EmptyState, Table, Td } from '@/components/ui';
import { formatDateTime } from '@/lib/time';
import { itemLink } from './StudentDashboard';

export function TeacherDashboard({ data }: { data: StaffDashboard }) {
  return (
    <div className="space-y-8">
      <section aria-labelledby="my-courses" className="space-y-3">
        <h2 id="my-courses" className="text-lg font-semibold">My courses</h2>
        {data.courses.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.courses.map((c) => (
              <Link key={c.id} to={`/courses/${c.id}`}>
                <Card className="p-4 hover:ring-brand-500">
                  <p className="text-sm font-semibold text-brand-700">{c.code}</p>
                  <p className="text-sm">{c.title}</p>
                  <p className="mt-1 text-xs text-slate-500">{c.students_count} student{c.students_count === 1 ? '' : 's'}</p>
                </Card>
              </Link>
            ))}
          </div>
        ) : <EmptyState title="No courses yet">Create a course from the Courses page.</EmptyState>}
      </section>

      <section aria-labelledby="upcoming" className="space-y-3">
        <h2 id="upcoming" className="text-lg font-semibold">Activities</h2>
        <p className="text-sm text-slate-600">Due in the past week or later, with how many students have completed each.</p>
        <Table head={['Activity', 'Course', 'Due', 'Completed']}
          empty={data.activities.length ? undefined : <p className="p-6 text-center text-sm text-slate-500">No activities yet. Post a material marked “to read” to create one.</p>}>
          {data.activities.map((a) => (
            <tr key={a.id}>
              <Td>
                <span className="text-xs uppercase text-slate-500">{ACTIVITY_LABEL[a.type]}</span><br />
                <Link to={itemLink(a)} className="font-medium hover:underline">{a.title}</Link>
              </Td>
              <Td>{a.course.code}</Td>
              <Td>{a.due_at ? <>{formatDateTime(a.due_at)}<br /><Countdown dueAt={a.due_at} className="text-xs" /></> : '—'}</Td>
              <Td>
                <span className="tabular-nums">{a.completed_count ?? 0} / {a.students_count ?? 0}</span>
                <div className="mt-1 h-1.5 w-24 rounded bg-slate-200" aria-hidden="true">
                  <div className="h-1.5 rounded bg-brand-600" style={{ width: `${a.students_count ? Math.round(((a.completed_count ?? 0) / a.students_count) * 100) : 0}%` }} />
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      </section>
    </div>
  );
}
