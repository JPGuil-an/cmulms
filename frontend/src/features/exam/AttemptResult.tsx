import { Link } from 'react-router-dom';
import type { AttemptView } from '@/api/types';
import { Alert, Badge, Card, PageHeader, cx } from '@/components/ui';
import { SUBMIT_LABEL } from '@/features/quizzes/QuizPage';
import { formatDateTime } from '@/lib/time';

const LETTER = 'ABCDEFGHIJ';
const WHEN = { immediately: 'right away', after_close: 'after the quiz closes', never: 'not shown' } as const;

/** Student's view of a finished attempt, limited by the quiz's review settings (enforced by the server). */
export function AttemptResult({ attempt }: { attempt: AttemptView }) {
  const r = attempt.review!;
  return (
    <>
      <div className="mb-2"><Link to={`/courses/${attempt.quiz.course_id}/quizzes/${attempt.quiz.id}`} className="text-sm text-brand-700 hover:underline">← Back to the quiz</Link></div>
      <PageHeader title={`${attempt.quiz.title}: attempt ${attempt.attempt_no}`}
        subtitle={<>{attempt.submit_type && SUBMIT_LABEL[attempt.submit_type]} {attempt.submitted_at && formatDateTime(attempt.submitted_at)} (server time)</>} />
      <Card className="mb-6 max-w-3xl p-5">
        {r.score_visible
          ? <p className="text-2xl font-semibold tabular-nums">{Number(attempt.score)} <span className="text-base font-normal text-slate-600">/ {Number(attempt.max_score)} points</span></p>
          : <p className="text-sm text-slate-700">Your score is {r.show_score === 'never' ? 'not shown for this quiz' : `shown ${WHEN[r.show_score]}`}.</p>}
        {!r.answers_visible && <p className="mt-2 text-sm text-slate-600">The correct answers are {r.show_answers === 'never' ? 'not shown for this quiz' : `shown ${WHEN[r.show_answers]}`}.</p>}
      </Card>
      {r.answers_visible && <ReviewList attempt={attempt} />}
    </>
  );
}

export function ReviewList({ attempt, staff = false }: { attempt: AttemptView; staff?: boolean }) {
  return (
    <ol className="max-w-3xl space-y-3">
      {attempt.questions.map((q, i) => (
        <li key={q.id}>
          <Card className="p-4">
            <div className="flex items-baseline justify-between gap-2">
              <p className="whitespace-pre-wrap font-medium"><span className="mr-2 text-slate-500">{i + 1}.</span>{q.body}</p>
              {q.result && (q.result.is_correct
                ? <Badge tone="green">+{Number(q.result.points_awarded)}</Badge>
                : <Badge tone="red">0 / {Number(q.points)}</Badge>)}
            </div>
            <ul className="mt-2 space-y-1 text-sm">
              {q.options.map((o, k) => {
                const mine = q.answer?.option_id === o.id;
                return (
                  <li key={o.id} className={cx('rounded px-2 py-1', o.is_correct && 'bg-green-50 font-medium text-green-900', mine && !o.is_correct && 'bg-red-50 text-red-900')}>
                    {LETTER[k]}. {o.body}
                    {mine && <span className="ml-2 text-xs">({staff ? 'chosen' : 'your answer'})</span>}
                    {o.is_correct && <span className="ml-2 text-xs">(correct)</span>}
                  </li>
                );
              })}
            </ul>
            {!q.answer?.option_id && <p className="mt-1 text-xs text-slate-500">Not answered.</p>}
            {staff && !!q.change_count && <p className="mt-1 text-xs text-slate-500">Answer changed {q.change_count} time{q.change_count === 1 ? '' : 's'}.</p>}
            {q.explanation && <p className="mt-2 text-sm text-slate-700"><span className="font-medium">Explanation:</span> {q.explanation}</p>}
          </Card>
        </li>
      ))}
    </ol>
  );
}

export function StaffAttemptView({ attempt }: { attempt: AttemptView }) {
  const d = attempt.device ?? {};
  const changed = (a?: string | null, b?: string | null) => a && b && a !== b;
  return (
    <>
      <div className="mb-2"><Link to={`/courses/${attempt.quiz.course_id}/quizzes/${attempt.quiz.id}`} className="text-sm text-brand-700 hover:underline">← Attempts</Link></div>
      <PageHeader title={`${attempt.student?.full_name}: ${attempt.quiz.title}, attempt ${attempt.attempt_no}`}
        subtitle={attempt.status === 'in_progress' ? 'In progress' : <>{attempt.submit_type && SUBMIT_LABEL[attempt.submit_type]} {attempt.submitted_at && formatDateTime(attempt.submitted_at)}</>} />
      <div className="mb-6 grid max-w-4xl gap-4 md:grid-cols-2">
        <Card className="space-y-1 p-4 text-sm">
          <p><span className="font-medium">Score:</span> {attempt.score !== null ? `${Number(attempt.score)} / ${Number(attempt.max_score)}` : 'not graded yet'}</p>
          <p><span className="font-medium">Started:</span> {formatDateTime(attempt.started_at)}</p>
          {attempt.ends_at && <p><span className="font-medium">Time limit ends:</span> {formatDateTime(attempt.ends_at)}{attempt.extra_time_seconds > 0 && ` (includes ${attempt.extra_time_seconds / 60} extra min)`}</p>}
          <p><span className="font-medium">Honesty statement:</span> {attempt.honesty_accepted_at ? `accepted ${formatDateTime(attempt.honesty_accepted_at)}` : 'not accepted (not a manual submit)'}</p>
        </Card>
        <Card className="space-y-1 p-4 text-sm">
          <p><span className="font-medium">IP at start / submit:</span> <span className="font-mono">{d.start_ip ?? '—'} / {d.submit_ip ?? '—'}</span>
            {changed(d.start_ip, d.submit_ip) && <Badge tone="amber">changed</Badge>}</p>
          <p className="truncate" title={d.start_user_agent ?? ''}><span className="font-medium">Browser at start:</span> {d.start_user_agent ?? '—'}</p>
          {changed(d.start_user_agent, d.submit_user_agent) && <p className="text-amber-800">Browser changed before submitting.</p>}
        </Card>
      </div>
      {!!attempt.events?.length && (
        <Card className="mb-6 max-w-4xl p-4">
          <h2 className="mb-1 font-semibold">Recorded events</h2>
          <p className="mb-2 text-xs text-slate-500">Flags for review, not proof of cheating: notifications and system pop-ups also move focus.</p>
          <ul className="text-sm">
            {attempt.events.map((e, i) => <li key={i} className="tabular-nums">{formatDateTime(e.occurred_at)} · {e.type.replace(/_/g, ' ')}{e.duration_ms ? ` · ${Math.round(e.duration_ms / 1000)} s` : ''}</li>)}
          </ul>
        </Card>
      )}
      {attempt.status === 'in_progress' && <div className="mb-4 max-w-3xl"><Alert tone="info">The student is still working. Answers shown are the ones saved so far.</Alert></div>}
      <ReviewList attempt={attempt} staff />
    </>
  );
}
