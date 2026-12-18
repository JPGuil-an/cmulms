import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { attemptApi, quizApi } from '@/api/quizzes';
import type { Quiz, QuizAttemptsRow, SubmitType } from '@/api/types';
import { Countdown } from '@/components/Countdown';
import { toast } from '@/components/toast';
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, PageLoader, Table, Td } from '@/components/ui';
import { formatDateTime } from '@/lib/time';
import { ItemAnalysisView } from './ItemAnalysisView';
import { quizStateBadge } from './QuizzesTab';

export const SUBMIT_LABEL: Record<SubmitType, string> = {
  manual: 'Submitted', auto_timeout: 'Time ran out', auto_violation: 'Auto-submitted (violations)', teacher_forced: 'Submitted by teacher',
};

export default function QuizPage() {
  const courseId = Number(useParams().courseId);
  const quizId = Number(useParams().quizId);
  const q = useQuery({ queryKey: ['quiz', quizId], queryFn: () => quizApi.get(quizId) });
  if (q.isLoading) return <PageLoader />;
  if (q.error) {
    const status = q.error instanceof ApiError ? q.error.status : 0;
    return <Alert title={status === 403 ? 'No access' : 'Error'}>{status === 403 ? 'This quiz is not available to you.' : q.error.message}</Alert>;
  }
  const quiz = q.data!;

  return (
    <>
      <div className="mb-2"><Link to={`/courses/${courseId}?tab=quizzes`} className="text-sm text-brand-700 hover:underline">← Quizzes</Link></div>
      <PageHeader title={quiz.title} subtitle={<span className="inline-flex items-center gap-2">{quizStateBadge(quiz)} {summary(quiz)}</span>} />
      {quiz.can.manage ? <TeacherView quiz={quiz} /> : <StudentView quiz={quiz} />}
    </>
  );
}

function summary(q: Quiz) {
  return [
    `${q.question_count} questions`,
    q.time_limit_minutes ? `${q.time_limit_minutes} minutes` : 'no time limit',
    `${q.max_attempts} attempt${q.max_attempts === 1 ? '' : 's'} (${q.scoring_method} score kept)`,
  ].join(' · ');
}

function Window({ quiz }: { quiz: Quiz }) {
  return (
    <p className="text-sm text-slate-700">
      {quiz.opens_at && <>Opens {formatDateTime(quiz.opens_at)}. </>}
      {quiz.closes_at ? <>Closes {formatDateTime(quiz.closes_at)}{quiz.state === 'open' && <> (<Countdown dueAt={quiz.closes_at} />)</>}.</> : 'No closing time.'}
    </p>
  );
}

function StudentView({ quiz }: { quiz: Quiz }) {
  const my = quiz.my!;
  const left = my.attempts_allowed - my.attempts_used;
  const base = `/courses/${quiz.course_id}`;

  return (
    <div className="max-w-3xl space-y-4">
      <Card className="space-y-3 p-5">
        <Window quiz={quiz} />
        {quiz.instructions && <p className="whitespace-pre-wrap text-sm">{quiz.instructions}</p>}
        <p className="text-sm">Attempts used: <strong>{my.attempts_used}</strong> of {my.attempts_allowed}
          {my.kept_score !== null && <> · Score kept: <strong>{my.kept_score}</strong></>}</p>
        {my.in_progress_attempt_id ? (
          <Link to={`${base}/attempts/${my.in_progress_attempt_id}`} className="inline-flex rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">Resume attempt</Link>
        ) : quiz.state === 'open' && left > 0 && quiz.can.take ? (
          <Link to={`${base}/quizzes/${quiz.id}/start`} className="inline-flex rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
            {my.attempts_used ? 'Start another attempt' : 'Start quiz'}
          </Link>
        ) : (
          <p className="text-sm text-slate-600">{quiz.state === 'upcoming' ? 'This quiz has not opened yet.' : quiz.state === 'closed' ? 'This quiz is closed.' : 'You have no attempts left.'}</p>
        )}
      </Card>
      {my.attempts.length > 0 && (
        <Table head={['Attempt', 'Submitted', 'Score', '']}>
          {my.attempts.map((a) => (
            <tr key={a.id}>
              <Td>#{a.attempt_no}</Td>
              <Td>{a.submitted_at ? <>{formatDateTime(a.submitted_at)}<br /><span className="text-xs text-slate-500">{a.submit_type && SUBMIT_LABEL[a.submit_type]}</span></> : <Badge tone="sky">In progress</Badge>}</Td>
              <Td className="tabular-nums">{a.score !== null ? `${Number(a.score)} / ${Number(a.max_score)}` : '—'}</Td>
              <Td><Link className="text-brand-700 hover:underline" to={`${base}/attempts/${a.id}`}>{a.status === 'in_progress' ? 'Resume' : 'Review'}</Link></Td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

type Action = { kind: 'extra-time' | 'reopen' | 'force' | 'extra-attempt'; row: QuizAttemptsRow; attemptId?: number };

function TeacherView({ quiz }: { quiz: Quiz }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [action, setAction] = useState<Action | null>(null);
  const [view, setView] = useState<'attempts' | 'analysis'>('attempts');
  const attemptsQ = useQuery({ queryKey: ['quiz-attempts', quiz.id], queryFn: () => quizApi.attempts(quiz.id), refetchInterval: quiz.state === 'open' ? 20_000 : false });
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? (Object.values(e.errors)[0]?.[0] ?? e.message) : 'Request failed.');
  const exportCsv = useMutation({ mutationFn: () => quizApi.exportCsv(quiz.id), onError: fail });
  const publish = useMutation({
    mutationFn: (on: boolean) => quizApi.update(quiz.id, { is_published: on }),
    onSuccess: (q) => { qc.setQueryData(['quiz', quiz.id], q); qc.invalidateQueries({ queryKey: ['quizzes', quiz.course_id] }); toast.success(q.is_published ? 'Published. Students have been notified.' : 'Unpublished.'); },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () => quizApi.remove(quiz.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['quizzes', quiz.course_id] }); navigate(`/courses/${quiz.course_id}?tab=quizzes`); },
    onError: fail,
  });
  const rows = attemptsQ.data ?? [];
  const started = rows.filter((r) => r.attempts.length).length;

  return (
    <div className="space-y-6">
      <Card className="space-y-3 p-5">
        <Window quiz={quiz} />
        <ul className="text-sm text-slate-700">
          {quiz.rules?.map((r) => <li key={r.pool_id}>{r.pick_count} from “{r.pool_name}” ({r.available} in pool){r.points_override !== null && `, ${Number(r.points_override)} pt each`}</li>)}
        </ul>
        <p className="text-sm text-slate-700">Worth {quiz.total_points} points. Students see their score {label(quiz.review_settings.show_score)} and the answers {label(quiz.review_settings.show_answers)}.</p>
        <div className="flex flex-wrap gap-2">
          <Link to={`/courses/${quiz.course_id}/quizzes/${quiz.id}/edit`} className="inline-flex rounded-md bg-white px-3 py-2 text-sm font-medium ring-1 ring-slate-300 hover:bg-slate-50">Edit</Link>
          {quiz.is_published
            ? !quiz.attempts_count && <Button variant="secondary" loading={publish.isPending} onClick={() => publish.mutate(false)}>Unpublish</Button>
            : <Button loading={publish.isPending} onClick={() => publish.mutate(true)}>Publish</Button>}
          <Button variant="ghost" loading={remove.isPending} onClick={() => window.confirm(quiz.attempts_count ? 'Delete this quiz? Students\' attempts are kept but hidden.' : 'Delete this quiz?') && remove.mutate()}>Delete</Button>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b">
        <div role="tablist" aria-label="Quiz results" className="flex gap-1">
          {(['attempts', 'analysis'] as const).map((k) => (
            <button key={k} role="tab" type="button" aria-selected={view === k} onClick={() => setView(k)}
              className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${view === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>
              {k === 'attempts' ? 'Attempts' : 'Item analysis'}
            </button>
          ))}
        </div>
        <Button size="sm" variant="secondary" loading={exportCsv.isPending} onClick={() => exportCsv.mutate()}>Export CSV</Button>
      </div>
      {view === 'analysis' ? <ItemAnalysisView quizId={quiz.id} /> : (
      <section className="space-y-2">
        <p className="text-right text-sm text-slate-600">{started} of {rows.length} students started</p>
        {attemptsQ.isLoading ? <PageLoader /> : (
          <Table head={['Student', 'Attempts', 'Score kept', '']}>
            {rows.map((row) => (
              <tr key={row.student.id}>
                <Td><span className="font-medium">{row.student.full_name}</span><br /><span className="text-xs text-slate-500">{row.student.id_number}</span></Td>
                <Td>
                  {row.attempts.length === 0 ? <span className="text-slate-500">Not started</span> : (
                    <ul className="space-y-1.5">
                      {row.attempts.map((a) => (
                        <li key={a.id} className="flex flex-wrap items-center gap-2">
                          <Link to={`/courses/${quiz.course_id}/attempts/${a.id}`} className="text-brand-700 hover:underline">#{a.attempt_no}</Link>
                          {a.violation_count > 0 && <Badge tone="amber">{a.violation_count} leave{a.violation_count === 1 ? '' : 's'}</Badge>}
                          {a.status === 'in_progress'
                            ? <><Badge tone="sky">In progress</Badge>{a.ends_at && <Countdown dueAt={a.ends_at} className="text-xs" />}
                              <Button size="sm" variant="ghost" onClick={() => setAction({ kind: 'extra-time', row, attemptId: a.id })}>Extra time</Button>
                              <Button size="sm" variant="ghost" onClick={() => setAction({ kind: 'force', row, attemptId: a.id })}>Submit now</Button></>
                            : <><span className="tabular-nums">{Number(a.score)} / {Number(a.max_score)}</span>
                              <span className="text-xs text-slate-500">{a.submit_type && SUBMIT_LABEL[a.submit_type]}</span>
                              <Button size="sm" variant="ghost" onClick={() => setAction({ kind: 'reopen', row, attemptId: a.id })}>Reopen</Button></>}
                        </li>
                      ))}
                    </ul>
                  )}
                </Td>
                <Td className="tabular-nums">{row.kept_score ?? '—'}</Td>
                <Td><Button size="sm" variant="ghost" onClick={() => setAction({ kind: 'extra-attempt', row })}>
                  Extra attempt <span className="sr-only">for {row.student.full_name}</span></Button>
                  <span className="block text-xs text-slate-500">{row.attempts.length}/{row.attempts_allowed} used</span></Td>
              </tr>
            ))}
          </Table>
        )}
      </section>
      )}
      <ActionDialog quizId={quiz.id} action={action} onClose={() => setAction(null)} />
    </div>
  );
}

const label = (w: string) => (w === 'immediately' ? 'right away' : w === 'after_close' ? 'after the quiz closes' : 'never');

const TITLES = { 'extra-time': 'Give extra time', reopen: 'Reopen attempt', force: 'Submit attempt now', 'extra-attempt': 'Give an extra attempt' };

function ActionDialog({ quizId, action, onClose }: { quizId: number; action: Action | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [minutes, setMinutes] = useState(10);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [openedFor, setOpenedFor] = useState<Action | null>(null);
  if (action !== openedFor) { setOpenedFor(action); setMinutes(10); setReason(''); setError(''); }

  const run = useMutation({
    mutationFn: (): Promise<unknown> => {
      const r = reason.trim();
      switch (action!.kind) {
        case 'extra-time': return attemptApi.extraTime(action!.attemptId!, minutes, r);
        case 'reopen': return attemptApi.reopen(action!.attemptId!, minutes, r);
        case 'force': return attemptApi.forceSubmit(action!.attemptId!, r);
        default: return quizApi.extraAttempt(quizId, action!.row.student.id, r);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['quiz-attempts', quizId] });
      toast.success('Done. The change is recorded in the audit log.');
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? (Object.values(e.errors)[0]?.[0] ?? e.message) : 'Request failed.'),
  });
  const needsMinutes = action?.kind === 'extra-time' || action?.kind === 'reopen';

  return (
    <Modal open={!!action} onClose={onClose} title={action ? `${TITLES[action.kind]}: ${action.row.student.full_name}` : ''}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="attempt-action" loading={run.isPending}>Confirm</Button></>}>
      <form id="attempt-action" noValidate className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        if (reason.trim().length < 3) return setError('Give a reason (at least 3 characters).');
        run.mutate();
      }}>
        {error && <Alert>{error}</Alert>}
        {action?.kind === 'reopen' && <p className="text-sm text-slate-600">The student can continue with their saved answers. The attempt is graded again when it is submitted.</p>}
        {needsMinutes && <Field label={action?.kind === 'reopen' ? 'Minutes the student gets' : 'Minutes to add'}>
          {(id) => <Input id={id} type="number" min={1} max={240} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className="w-28" />}</Field>}
        <Field label="Reason" hint="Required. Saved with your name in the audit log.">
          {(id, d) => <Input id={id} aria-describedby={d} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}
