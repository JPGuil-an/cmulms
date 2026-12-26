import { Link } from 'react-router-dom';
import type { StaffDashboard } from '@/api/types';
import { ActivityIcon } from '@/components/ActivityIcon';
import { ACTIVITY_LABEL, Countdown } from '@/components/Countdown';
import { Block, EmptyState, Table, Td } from '@/components/ui';
import { CourseCard } from '@/features/courses/CourseCard';
import { formatDateTime } from '@/lib/time';
import { itemLink } from './StudentDashboard';

export function TeacherDashboard({ data }: { data: StaffDashboard }) {
  return (
    <div className="space-y-6">
      <Block title="My courses" id="my-courses">
        {data.courses.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.courses.map((c) => (
              <CourseCard key={c.id} id={c.id} code={c.code} title={c.title} meta={`${c.students_count} student${c.students_count === 1 ? '' : 's'}`} />
            ))}
          </div>
        ) : <EmptyState title="No courses yet">Create a course from the My courses page.</EmptyState>}
      </Block>

      <Block title="Activities" id="upcoming">
        <p className="mb-3 text-[0.95rem] text-slate-600">Due in the past week or later, with how many students have completed each.</p>
        <Table head={['Activity', 'Course', 'Due', 'Completed']}
          empty={data.activities.length ? undefined : <p className="p-6 text-center text-sm text-slate-500">No activities yet. Post a material marked “to read” to create one.</p>}>
          {data.activities.map((a) => {
            const pct = a.students_count ? Math.round(((a.completed_count ?? 0) / a.students_count) * 100) : 0;
            return (
              <tr key={a.id}>
                <Td>
                  <div className="flex items-center gap-3">
                    <ActivityIcon type={a.type} size="sm" />
                    <div>
                      <Link to={itemLink(a)} className="font-semibold hover:underline">{a.title}</Link>
                      <p className="text-xs text-slate-600">{ACTIVITY_LABEL[a.type]}</p>
                    </div>
                  </div>
                </Td>
                <Td>{a.course.code}</Td>
                <Td>{a.due_at ? <>{formatDateTime(a.due_at)}<br /><Countdown dueAt={a.due_at} className="text-xs" /></> : '—'}</Td>
                <Td>
                  <span className="tabular-nums">{a.completed_count ?? 0} / {a.students_count ?? 0}</span>
                  <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-[#e9ecef]" aria-hidden="true">
                    <div className="h-1.5 bg-brand-600" style={{ width: `${pct}%` }} />
                  </div>
                </Td>
              </tr>
            );
          })}
        </Table>
      </Block>
    </div>
  );
}
