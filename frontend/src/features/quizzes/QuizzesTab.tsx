import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { quizApi } from '@/api/quizzes';
import type { Course, Quiz } from '@/api/types';
import { Countdown } from '@/components/Countdown';
import { Alert, Badge, PageLoader, Table, Td } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

export function quizStateBadge(q: Pick<Quiz, 'state' | 'is_published'>) {
  if (!q.is_published) return <Badge>Draft</Badge>;
  return q.state === 'open' ? <Badge tone="green">Open</Badge> : q.state === 'upcoming' ? <Badge tone="sky">Upcoming</Badge> : <Badge>Closed</Badge>;
}

export function QuizzesTab({ course }: { course: Course }) {
  const q = useQuery({ queryKey: ['quizzes', course.id], queryFn: () => quizApi.list(course.id) });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const quizzes = q.data ?? [];
  const manage = course.can.manage;

  return (
    <div className="space-y-4">
      {manage && (
        <div className="flex justify-end">
          <Link to={`/courses/${course.id}/quizzes/new`} className="inline-flex rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">New quiz</Link>
        </div>
      )}
      <Table head={['Quiz', 'Window', 'Details', manage ? 'Attempts' : 'You']}
        empty={quizzes.length ? undefined : <p className="p-6 text-center text-sm text-slate-500">No quizzes yet.</p>}>
        {quizzes.map((z) => (
          <tr key={z.id}>
            <Td>
              <Link to={`/courses/${course.id}/quizzes/${z.id}`} className="font-medium hover:underline">{z.title}</Link>
              <div className="mt-1">{quizStateBadge(z)}</div>
            </Td>
            <Td className="text-slate-700">
              {z.opens_at ? <>Opens {formatDateTime(z.opens_at)}<br /></> : null}
              {z.closes_at ? <>Closes {formatDateTime(z.closes_at)}{z.state === 'open' && <><br /><Countdown dueAt={z.closes_at} className="text-xs" /></>}</> : 'No closing time'}
            </Td>
            <Td className="text-slate-700">
              {z.question_count} questions · {z.time_limit_minutes ? `${z.time_limit_minutes} min` : 'no time limit'} · {z.max_attempts} attempt{z.max_attempts === 1 ? '' : 's'}
            </Td>
            <Td>
              {manage ? <span className="tabular-nums">{z.attempts_count ?? 0}</span> : <StudentCell quiz={z} courseId={course.id} />}
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function StudentCell({ quiz, courseId }: { quiz: Quiz; courseId: number }) {
  const my = quiz.my!;
  if (my.in_progress_attempt_id) {
    return <Link to={`/courses/${courseId}/attempts/${my.in_progress_attempt_id}`} className="font-medium text-brand-700 hover:underline">Resume</Link>;
  }
  return (
    <span className="text-sm">
      {my.kept_score !== null && <span className="font-medium">{my.kept_score} pts · </span>}
      {my.attempts_used}/{my.attempts_allowed} used
    </span>
  );
}
