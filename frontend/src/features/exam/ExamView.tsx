import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError, setDeviceFingerprint } from '@/api/client';
import { attemptApi, type EventsResult } from '@/api/quizzes';
import type { AttemptView } from '@/api/types';
import { Alert, Button, Modal, cx } from '@/components/ui';
import { deviceFingerprint } from '@/lib/fingerprint';
import { ExamTimer } from './ExamTimer';
import { CameraTile } from './integrity/CameraTile';
import { useCameraFaceEvents } from './integrity/useCameraFaceEvents';
import { useClipboardGuard } from './integrity/useClipboardGuard';
import { useEventLog } from './integrity/useEventLog';
import { useFocusTracking } from './integrity/useFocusTracking';
import { useFullscreen } from './integrity/useFullscreen';
import { useAutosave, type SaveState } from './useAutosave';

const LETTER = 'ABCDEFGHIJ';
const SAVE_TEXT: Record<SaveState, string> = { saving: 'Saving…', saved: 'Saved', retrying: 'Not saved yet, retrying…', rejected: 'Could not save this answer' };

export function ExamView({ attempt, onFinished }: { attempt: AttemptView; onFinished: () => void }) {
  const qc = useQueryClient();
  const quiz = attempt.quiz;
  const [endsAt, setEndsAt] = useState(attempt.ends_at);
  const [ended, setEnded] = useState<'time' | 'violation' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [warning, setWarning] = useState<EventsResult | null>(null);
  const live = ended === null;

  const save = useAutosave(attempt, {
    onTimeUp: () => setEnded('time'),
    onSynced: (e) => e && e !== endsAt && setEndsAt(e), // extra time granted by the teacher shows up here
  });
  // The server applies the violation policy; this only shows its decision.
  const events = useEventLog(attempt.id, (r) => {
    if (r.status !== 'in_progress') setEnded(r.submit_type === 'auto_violation' ? 'violation' : 'time');
    else if (r.warn) setWarning(r);
  }, live);
  const log = events.log;
  useFocusTracking(log, live);
  useClipboardGuard(log, live);
  const fs = useFullscreen(quiz.fullscreen_required && live, log);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cam = useCameraFaceEvents(quiz.camera_required && live, videoRef, log);

  useEffect(() => {
    let off = false;
    void deviceFingerprint().then((fp) => !off && setDeviceFingerprint(fp));
    return () => { off = true; setDeviceFingerprint(null); };
  }, []);

  // Connection drops are recorded too (they explain gaps in the timeline).
  useEffect(() => {
    if (!live) return;
    let since: number | null = null;
    const down = () => { since = Date.now(); log('offline'); };
    const up = () => { if (since !== null) log('online', { duration_ms: Date.now() - since }); since = null; };
    window.addEventListener('offline', down);
    window.addEventListener('online', up);
    return () => { window.removeEventListener('offline', down); window.removeEventListener('online', up); };
  }, [log, live]);

  const cameraBlocked = quiz.camera_required && ['lost', 'denied', 'unsupported'].includes(cam.camera);
  const fullscreenBlocked = quiz.fullscreen_required && fs.supported && !fs.isFull;
  const blocked = live && (cameraBlocked || fullscreenBlocked);
  const answered = attempt.questions.filter((q) => save.answers[q.id] != null).length;
  const total = attempt.questions.length;

  return (
    <div className="select-none pb-24" data-exam-shell>
      <div className="sticky top-0 z-10 -mx-4 mb-4 flex flex-wrap items-center justify-between gap-3 border-b bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div>
          <h1 className="text-lg font-semibold">{quiz.title}</h1>
          <p className="text-sm text-slate-600">Attempt {attempt.attempt_no} · {answered} of {total} answered</p>
        </div>
        <div className="flex items-center gap-3">
          {endsAt && <ExamTimer endsAt={endsAt} onExpired={() => setEnded((e) => e ?? 'time')} />}
          <Button onClick={() => setConfirming(true)}>Submit</Button>
        </div>
      </div>

      {save.offline && (
        <div className="mb-4">
          <Alert tone="warning" title={save.online ? 'Connection problem' : 'You are offline'}>
            Your answers are kept on this device and will be sent automatically when the connection returns. Keep this page open.
            Answers that reach the server after the time limit cannot be accepted.
          </Alert>
        </div>
      )}
      {quiz.instructions && <p className="mb-4 whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm text-slate-700">{quiz.instructions}</p>}
      <details className="mb-4 rounded-md bg-slate-50 p-3 text-sm text-slate-700">
        <summary className="cursor-pointer font-medium">About exam protections</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Leaving this window, switching tabs{quiz.fullscreen_required && ' and leaving full screen'} are recorded with the time and how long you were away.
            {quiz.violation_policy === 'warn' && ' You will see a warning each time.'}
            {quiz.violation_policy === 'auto_submit' && ` After ${quiz.violation_threshold} times your attempt is submitted automatically.`}</li>
          <li>Copy, paste, right-click and some keyboard shortcuts are turned off, and attempts are recorded. This is a deterrent only:
            a web page cannot stop screenshots taken by the operating system or a photo taken with a phone.</li>
          {quiz.camera_required && <li>Your camera must stay on. The picture is shown only to you and checked on this device for a face;
            it is never uploaded or recorded. Only events such as &ldquo;no face for 8 seconds&rdquo; are sent.</li>}
          <li>Your teacher sees these records as flags to review, not as proof of cheating.</li>
        </ul>
      </details>

      <div aria-hidden={blocked || undefined}>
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
      </div>

      {quiz.camera_required && <CameraTile videoRef={videoRef} camera={cam.camera} face={cam.face} />}
      {blocked && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/85 p-4" role="alertdialog" aria-modal="true" aria-labelledby="blocked-title">
          <div className="max-w-md space-y-4 rounded-lg bg-white p-6 shadow-xl">
            <h2 id="blocked-title" className="text-lg font-semibold">{cameraBlocked ? 'Camera required to continue' : 'Full screen required'}</h2>
            {cameraBlocked && (
              <p className="text-sm text-slate-700">
                {cam.camera === 'denied' ? 'Camera access was blocked. Allow the camera for this site in your browser settings (the camera icon in the address bar), then try again.'
                  : cam.camera === 'unsupported' ? 'This browser cannot use a camera. Use a recent Chrome, Edge or Firefox.'
                    : 'Your camera stopped. Check that it is connected and not used by another app.'}
              </p>
            )}
            {fullscreenBlocked && !cameraBlocked && <p className="text-sm text-slate-700">This quiz runs in full screen. Leaving full screen has been recorded.</p>}
            <p className="text-sm font-medium text-amber-800">The timer keeps running.</p>
            <div className="flex flex-wrap gap-2">
              {cameraBlocked && <Button onClick={() => void cam.retry()} loading={cam.camera === 'starting'}>Turn camera back on</Button>}
              {fullscreenBlocked && <Button variant={cameraBlocked ? 'secondary' : 'primary'} onClick={() => void fs.enter()}>Return to full screen</Button>}
            </div>
          </div>
        </div>
      )}

      <ViolationModal result={warning} onClose={() => { setWarning(null); if (quiz.fullscreen_required && fs.supported && !fs.isFull) void fs.enter(); }} />
      <SubmitDialog open={confirming && live} onClose={() => setConfirming(false)} attempt={attempt} unanswered={total - answered}
        flush={async () => { await save.flush(); await events.flush(); }}
        onSubmitted={(a) => { qc.setQueryData(['attempt', attempt.id], a); onFinished(); }} />
      <Ended reason={ended} attemptId={attempt.id} onFinished={onFinished} />
    </div>
  );
}

function ViolationModal({ result, onClose }: { result: EventsResult | null; onClose: () => void }) {
  if (!result) return null;
  const auto = result.violation_policy === 'auto_submit' && result.violation_threshold;
  return (
    <Modal open onClose={onClose} title="You left the exam" footer={<Button onClick={onClose}>Back to the exam</Button>}>
      <div className="space-y-3 text-sm" role="alert">
        <p>Leaving the exam window, switching tabs or leaving full screen is recorded, and your teacher can see it.</p>
        <p className="font-medium">{auto
          ? `Recorded: ${result.violation_count} of ${result.violation_threshold}. At ${result.violation_threshold}, your attempt is submitted automatically.`
          : `Recorded so far: ${result.violation_count} time${result.violation_count === 1 ? '' : 's'}.`}</p>
        <p className="text-slate-600">If a notification or a pop-up you did not open caused this, tell your teacher.</p>
      </div>
    </Modal>
  );
}

function SubmitDialog({ open, onClose, attempt, unanswered, flush, onSubmitted }: {
  open: boolean; onClose: () => void; attempt: AttemptView; unanswered: number; flush: () => Promise<void>; onSubmitted: (a: AttemptView) => void;
}) {
  const [honest, setHonest] = useState(false);
  const submit = useMutation({
    mutationFn: async () => { await flush(); return attemptApi.submit(attempt.id, await deviceFingerprint()); },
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

/** Time is up (or the violation policy ended the attempt): wait until the server reports the result. */
function Ended({ reason, attemptId, onFinished }: { reason: 'time' | 'violation' | null; attemptId: number; onFinished: () => void }) {
  const open = reason !== null;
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
    <Modal open={open} onClose={() => undefined} title={reason === 'violation' ? 'Your attempt was submitted' : 'Time is up'}>
      <p className="text-sm" role="status">{reason === 'violation'
        ? 'The quiz limit for leaving the exam window was reached, so your attempt was submitted automatically. Your saved answers are graded. Please wait…'
        : 'Your answers have been saved and the attempt is being submitted. Please wait…'}</p>
    </Modal>
  );
}
