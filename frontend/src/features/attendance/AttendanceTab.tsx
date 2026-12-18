import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { attendanceApi } from '@/api/attendance';
import type { Course } from '@/api/types';
import { Alert, Button, PageLoader, Table, Td } from '@/components/ui';
import { AttendanceBadge, StateBadge, sessionPath, windowLabel } from './shared';
import { SessionForm } from './SessionForm';

/** Course tab: teachers manage sessions; students see their status and check in. */
export function AttendanceTab({ course }: { course: Course }) {
  const [creating, setCreating] = useState(false);
  const q = useQuery({ queryKey: ['attendance', 'list', course.id], queryFn: () => attendanceApi.list(course.id), refetchInterval: 60_000 });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const sessions = q.data ?? [];
  const manage = course.can.manage;
  const students = course.students_count ?? 0;

  return (
    <div className="space-y-4">
      {manage && (
        <div className="flex justify-end">
          <Button onClick={() => setCreating(true)}>New session</Button>
        </div>
      )}
      <Table head={['Session', 'Check-in window', 'Status', manage ? 'Checked in' : 'You']}
        empty={sessions.length ? undefined : <p className="p-6 text-center text-sm text-slate-500">No attendance sessions yet.</p>}>
        {sessions.map((s) => (
          <tr key={s.id}>
            <Td>
              <Link to={sessionPath(s)} className="font-medium hover:underline">{s.title}</Link>
              {s.requires_code && <span className="ml-2 text-xs text-slate-500">{s.code_rotates_minutes ? 'Rotating code' : 'Code'}</span>}
            </Td>
            <Td className="text-slate-700">{windowLabel(s)}</Td>
            <Td><StateBadge state={s.state} /></Td>
            <Td>
              {manage ? (
                <span className="tabular-nums">{(s.counts?.present ?? 0) + (s.counts?.late ?? 0)} / {students}
                  {!!s.counts?.late && <span className="text-xs text-amber-800"> ({s.counts.late} late)</span>}
                </span>
              ) : s.my_record ? (
                <AttendanceBadge status={s.my_record.status} />
              ) : s.state === 'open' && s.can.check_in ? (
                <Link to={sessionPath(s)} className="inline-flex rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">Check in</Link>
              ) : (
                <AttendanceBadge status={s.state === 'closed' ? 'absent' : 'pending'} />
              )}
            </Td>
          </tr>
        ))}
      </Table>
      {manage && <SessionForm open={creating} onClose={() => setCreating(false)} courseId={course.id} />}
    </div>
  );
}
