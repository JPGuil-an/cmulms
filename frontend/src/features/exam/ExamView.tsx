import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { attemptApi } from '@/api/quizzes';
import type { AttemptView } from '@/api/types';
import { Alert, Button, Modal, cx } from '@/components/ui';
import { ExamTimer } from './ExamTimer';
import { useAutosave, type SaveState } from './useAutosave';

const LETTER = 'ABCDEFGHIJ';
const SAVE_TEXT: Record<SaveState, string> = { saving: 'Saving…', saved: 'Saved', retrying: 'Not saved yet, retrying…', rejected: 'Could not save this answer' };

export function ExamView({ attempt, onFinished }: { attempt: AttemptView; onFinished: () => void }) {
  const qc = useQueryClient();
  const [endsAt, setEndsAt] = useState(attempt.ends_at);
  const [timeUp, setTimeUp] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const save = useAutosave(attempt, {
    onTimeUp: () => setTimeUp(true),
    onSynced: (e) => e && e !== endsAt && setEndsAt(e), // extra time granted by the teacher shows up here
  });
  const answered = attempt.questions.filter((q) => save.answers[q.id] != null).length;
  const total = attempt.questions.length;

  return (
    <div className="pb-24">
      <div className="sticky top-0 z-10 -mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 border-b bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div>
          <h1 className="text-lg font-semibold">{attempt.quiz.title}</h1>
          <p className="text-sm text-slate-600">Attempt {attempt.attempt_no} · {answered} of {total} answered</p>
        </div>
        <div className="flex items-center gap-3">
          {endsAt && <ExamTimer endsAt={endsAt} onExpired={() => setTimeUp(true)} />}
          <Button onClick={() => setConfirming(true)}>Submit</Button>
        </div>
      </div>

      {save.offline && (
        <div className="mb-4"><Alert tone="warning" title="Connection problem">Some answers are not saved yet. They will be sent automatically when the connection returns. Keep this page open.</Alert></div>
      )}
      {attempt.quiz.instructions && <p className="mb-4 whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm text-slate-700">{attempt.quiz.instructions}</p>}

      <nav aria-label="Questions" className="mb-6 flex flex-wrap gap-1.5">
        {attempt.questions.map((q, i) => (
          <a key={q.id} href={`#q-${q.id}`} className={cx('flex h-8 w-8 items-center justify-center rounded text-sm font-medium ring-1',
            save.answers[q.id] != null ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-700 ring-slate-300')}
            aria-label={`Question ${i + 1}${save.answers[q.id] != null ? ', answered' : ', not answered'}`}>{i + 1}</a>
        ))}
      </nav>

      <ol className="space-y-4">
        {attempt.questions.map((q, i) => (
          <li key={q.id} id={`q-${q.id}`} className="scroll-mt-24">
            <fieldset className="rounded-lg bg-white p-5 ring-1 ring-slate-200">
              <legend className="sr-only">Question {i + 1}</legend>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Question {i + 1} of {total} · {Number(q.points)} pt{Number(q.points) === 1 ? '' : 's'}</p>
                {save.state[q.id] && <p className={cx('text-xs', save.state[q.id] === 'saved' ? 'text-green-700' : save.state[q.id] === 'saving' ? 'text-slate-500' : 'text-red-700')} aria-live="polite">{SAVE_TEXT[save.state[q.id]]}</p>}
              </div>
              <p className="mb-4 whitespace-pre-wrap font-medium text-slate-900">{q.body}</p>
              <div className="space-y-2">
                {q.options.map((o, k) => {
                  const checked = save.answers[q.id] === o.id;
                  return (
                    <label key={o.id} className={cx('flex cursor-pointer items-start gap-3 rounded-md p-3 ring-1 transition-colors',
                      checked ? 'bg-brand-50 ring-brand-600' : 'ring-slate-200 hover:bg-slate-50')}>
                      <input type="radio" name={`q-${q.id}`} className="mt-0.5 h-4 w-4" checked={checked} onChange={() => save.choose(q.id, o.id)} />
                      <span><span className="mr-1 font-medium text-slate-500">{LETTER[k]}.</span>{o.body}</span>
                    </label>
                  );
                })}
              </div>
              {save.answers[q.id] != null && (
                <button type="button" className="mt-2 text-xs text-slate-500 underline hover:text-slate-800" onClick={() => save.choose(q.id, null)}>Clear my answer</button>
              )}
            </fieldset>
          </li>
        ))}
      </ol>

      <div className="mt-6 flex justify-end"><Button onClick={() => setConfirming(true)}>Submit</Button></div>

      <SubmitDialog open={confirming && !timeUp} onClose={() => setConfirming(false)} attempt={attempt} unanswered={total - answered}
        flush={save.flush} onSubmitted={(a) => { qc.setQueryData(['attempt', attempt.id], a); onFinished(); }} />
      <TimeUp open={timeUp} attemptId={attempt.id} onFinished={onFinished} />
    </div>
  );
}

function SubmitDialog({ open, onClose, attempt, unanswered, flush, onSubmitted }: {
  open: boolean; onClose: () => void; attempt: AttemptView; unanswered: number; flush: () => Promise<void>; onSubmitted: (a: AttemptView) => void;
}) {
  const [honest, setHonest] = useState(false);
  const submit = useMutation({
    mutationFn: async () => { await flush(); return attemptApi.submit(attempt.id); },
    onSuccess: onSubmitted,
  });
  const err = submit.error instanceof ApiError ? (Object.values(submit.error.errors)[0]?.[0] ?? submit.error.message) : submit.error ? 'Could not submit. Check your connection and try again.' : null;

  return (
    <Modal open={open} onClose={onClose} title="Submit this attempt?"
      footer={<><Button variant="secondary" onClick={onClose}>Keep working</Button>
        <Button onClick={() => submit.mutate()} disabled={!honest} loading={submit.isPending}>Submit</Button></>}>
      <div className="space-y-4 text-sm">
        {err && <Alert>{err}</Alert>}
        {unanswered > 0
          ? <Alert tone="warning">{unanswered} question{unanswered === 1 ? ' is' : 's are'} not answered.</Alert>
          : <p>You answered every question.</p>}
        <p>After you submit, you cannot change your answers.</p>
        <label className="flex items-start gap-2 font-medium">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={honest} onChange={(e) => setHonest(e.target.checked)} />
          I confirm that I answered this quiz myself, without help from other people or materials that are not allowed.
        </label>
      </div>
    </Modal>
  );
}

/** Time is up: the server submits the attempt; we poll until it reports the result. */
function TimeUp({ open, attemptId, onFinished }: { open: boolean; attemptId: number; onFinished: () => void }) {
  const qc = useQueryClient();
  const done = useRef(onFinished);
  done.current = onFinished;
  useEffect(() => {
    if (!open) return;
    let timer: ReturnType<typeof setTimeout>;
    let n = 0;
    const poll = () => {
      timer = setTimeout(async () => {
        try {
          const a = await attemptApi.get(attemptId);
          if (a.status !== 'in_progress') { qc.setQueryData(['attempt', attemptId], a); done.current(); return; }
        } catch { /* keep polling */ }
        if (++n < 40) poll();
      }, 3000);
    };
    poll();
    return () => clearTimeout(timer);
  }, [open, attemptId, qc]);
  return (
    <Modal open={open} onClose={() => undefined} title="Time is up">
      <p className="text-sm" role="status">Your answers have been saved and the attempt is being submitted. Please wait…</p>
    </Modal>
  );
}
