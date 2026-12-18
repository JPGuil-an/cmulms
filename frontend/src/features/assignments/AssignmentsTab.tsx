import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { assignmentApi } from '@/api/assignments';
import type { Course } from '@/api/types';
import { Countdown } from '@/components/Countdown';
import { Alert, Badge, Button, PageLoader, Table, Td } from '@/components/ui';
import { formatDateTime } from '@/lib/time';
import { AssignmentFormDialog } from './AssignmentFormDialog';
import { scoreText, submissionBadge } from './shared';

export function AssignmentsTab({ course }: { course: Course }) {
  const manage = course.can.manage;
  const [creating, setCreating] = useState(false);
  const q = useQuery({ queryKey: ['assignments', course.id], queryFn: () => assignmentApi.list(course.id) });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const list = q.data ?? [];

  return (
    <div className="space-y-4">
      {manage && <div className="flex justify-end"><Button onClick={() => setCreating(true)}>New assignment</Button></div>}
      <Table head={['Assignment', 'Due', 'Points', manage ? 'Submitted / graded' : 'Status']}
        empty={list.length ? undefined : <p className="p-6 text-center text-sm text-slate-500">No assignments yet.</p>}>
        {list.map((a) => (
          <tr key={a.id}>
            <Td>
              <Link to={`/courses/${course.id}/assignments/${a.id}`} className="font-medium hover:underline">{a.title}</Link>
              {!a.is_published && <span className="ml-2"><Badge>Draft</Badge></span>}
            </Td>
            <Td className="text-slate-700">
              {a.due_at ? <>{formatDateTime(a.due_at)}{!a.is_past_due && <><br /><Countdown dueAt={a.due_at} className="text-xs" /></>}</> : 'No due date'}
            </Td>
            <Td className="tabular-nums">{a.max_points}</Td>
            <Td>
              {manage
                ? <span className="tabular-nums">{a.submitted_count ?? 0} / {a.graded_count ?? 0}</span>
                : <span className="flex flex-wrap items-center gap-2">{submissionBadge(a.my_submission, a)}<span className="text-sm tabular-nums">{a.my_submission?.graded_at ? scoreText(a.my_submission, a.max_points) : ''}</span></span>}
            </Td>
          </tr>
        ))}
      </Table>
      {manage && <AssignmentFormDialog courseId={course.id} open={creating} onClose={() => setCreating(false)} />}
    </div>
  );
}
