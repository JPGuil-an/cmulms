import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { attemptApi, quizApi } from '@/api/quizzes';
import { deviceFingerprint } from '@/lib/fingerprint';
import { fullscreenSupported } from './integrity/useFullscreen';
import { SystemCheck } from './SystemCheck';
import { Alert, Button, Card, PageHeader, PageLoader } from '@/components/ui';

/** Shown before every start or resume. The server refuses to start without this acceptance. */
export default function DisclosurePage() {
  const courseId = Number(useParams().courseId);
  const quizId = Number(useParams().quizId);
  const navigate = useNavigate();
  const [agreed, setAgreed] = useState(false);
  const [systemOk, setSystemOk] = useState(false);
  const q = useQuery({ queryKey: ['disclosure', quizId], queryFn: () => quizApi.disclosure(quizId) });
  const start = useMutation({
    mutationFn: async () => {
      // Full screen can only be entered from a click, so it happens here, before the exam opens.
      if (q.data!.quiz.fullscreen_required && fullscreenSupported() && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen().catch(() => undefined);
      }
      return attemptApi.start(quizId, q.data!.version, await deviceFingerprint());
    },
    onSuccess: (a) => navigate(`/courses/${courseId}/attempts/${a.id}`, { replace: true }),
  });

  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const d = q.data!;
  const err = start.error instanceof ApiError ? (Object.values(start.error.errors)[0]?.[0] ?? start.error.message) : start.error ? 'Could not start. Check your connection.' : null;

  return (
    <>
      <div className="mb-2"><Link to={`/courses/${courseId}/quizzes/${quizId}`} className="text-sm text-brand-700 hover:underline">← Back to the quiz</Link></div>
      <PageHeader title={d.title} subtitle={`Disclosure version ${d.version}`} />
      <Card className="max-w-3xl space-y-5 p-6">
        <section>
          <h2 className="mb-2 font-semibold">Data recorded during this quiz, and why</h2>
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b"><th scope="col" className="py-1.5 pr-4">What</th><th scope="col" className="py-1.5">Why</th></tr></thead>
            <tbody>
              {d.items.map((it) => (
                <tr key={it.data} className="border-b last:border-0 align-top"><td className="py-1.5 pr-4 font-medium">{it.data}</td><td className="py-1.5 text-slate-700">{it.purpose}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-800">
          {d.statements.map((s) => <li key={s}>{s}</li>)}
        </ul>
        <p className="text-sm text-slate-700">Questions about your data: {d.dpo_contact}.</p>
        {(d.quiz.camera_required || d.quiz.fullscreen_required) && (
          <Alert tone="info">This quiz {[d.quiz.camera_required && 'uses your camera', d.quiz.fullscreen_required && 'runs in full screen'].filter(Boolean).join(' and ')}.</Alert>
        )}
        <SystemCheck quizId={quizId} settings={d.quiz} onReady={setSystemOk} />
        {err && <Alert>{err}</Alert>}
        <label className="flex items-start gap-2 text-sm font-medium">
          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          I have read this notice and agree to these records being made during the quiz.
        </label>
        <div className="flex gap-2">
          <Button disabled={!agreed || !systemOk} loading={start.isPending} onClick={() => start.mutate()}>I agree, start the quiz</Button>
          <Link to={`/courses/${courseId}/quizzes/${quizId}`} className="inline-flex items-center rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">Not now</Link>
        </div>
      </Card>
    </>
  );
}
