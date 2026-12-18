import { useQuery } from '@tanstack/react-query';
import { attemptApi } from '@/api/quizzes';
import type { IntegritySummary } from '@/api/types';
import { Alert, Badge, Card, PageLoader, Table, Td } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

export const EVENT_LABEL: Record<string, string> = {
  tab_hidden: 'Switched away from the tab', tab_visible: 'Came back to the tab', blur: 'Exam window lost focus', focus: 'Exam window focused again',
  mouse_leave: 'Pointer left the window', fullscreen_exit: 'Left full screen', copy: 'Tried to copy', cut: 'Tried to cut', paste: 'Tried to paste',
  contextmenu: 'Tried to right-click', printscreen: 'Pressed PrintScreen', shortcut: 'Blocked shortcut', face_missing: 'No face visible',
  multiple_faces: 'More than one face', camera_off: 'Camera off', camera_restored: 'Camera back on', ip_changed: 'IP address changed',
  device_changed: 'Device changed', offline: 'Went offline', online: 'Back online',
};

const secs = (s: number) => (s >= 90 ? `${Math.round(s / 60)} min` : `${s} s`);

function Stat({ label, value, note, flag }: { label: string; value: string | number; note?: string; flag?: boolean }) {
  return (
    <div className="rounded-md bg-slate-50 p-3">
      <p className="text-xs text-slate-600">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value} {flag && <Badge tone="amber">review</Badge>}</p>
      {note && <p className="text-xs text-slate-500">{note}</p>}
    </div>
  );
}

/** Per-attempt integrity report for teachers. Worded as flags for review, never as findings. */
export function IntegrityReportView({ attemptId }: { attemptId: number }) {
  const q = useQuery({ queryKey: ['attempt-report', attemptId], queryFn: () => attemptApi.report(attemptId) });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const r = q.data!;
  const s: IntegritySummary = r.summary;
  const clipboard = s.copy + s.cut + s.paste + s.contextmenu;

  return (
    <section aria-labelledby="integrity" className="mb-6 max-w-4xl space-y-4">
      <h2 id="integrity" className="text-lg font-semibold">Integrity report</h2>
      <Alert tone="info" title="Flags for review, not proof of cheating">
        Notifications, system pop-ups, a weak connection or a webcam driver can cause these events too. Talk to the student before drawing conclusions.
      </Alert>
      <Card className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-4">
        <Stat label="Time taken" value={s.time_taken_seconds === null ? '—' : secs(s.time_taken_seconds)} />
        <Stat label="Left the exam (counted)" value={s.violation_count} flag={s.violation_count > 0}
          note={r.quiz.violation_policy === 'auto_submit' ? `auto-submit at ${r.quiz.violation_threshold}` : r.quiz.violation_policy === 'warn' ? 'student was warned' : 'logged only'} />
        <Stat label="Tab / window leaves" value={s.tab_leaves} note={`${secs(s.away_seconds)} away in total`} />
        <Stat label="Full-screen exits" value={s.fullscreen_exits} />
        <Stat label="Copy / paste / right-click" value={clipboard} note={`${s.copy} copy · ${s.paste} paste · ${s.cut} cut · ${s.contextmenu} right-click`} flag={clipboard > 0} />
        <Stat label="PrintScreen / shortcuts" value={s.printscreen + s.shortcuts} flag={s.printscreen > 0} />
        {r.quiz.camera_required && <>
          <Stat label="No face visible" value={s.face_missing} note={`${secs(s.face_missing_seconds)} in total`} />
          <Stat label="More than one face" value={s.multiple_faces} note={`${secs(s.multiple_faces_seconds)} in total`} flag={s.multiple_faces > 0} />
          <Stat label="Camera off" value={s.camera_off} note={`${secs(s.camera_off_seconds)} in total`} />
        </>}
        <Stat label="IP / device changes" value={`${s.ip_changes} / ${s.device_changes}`} flag={s.ip_changes + s.device_changes > 0} />
        <Stat label="Went offline" value={s.offline} note={`${secs(s.offline_seconds)} in total`} />
      </Card>

      <details className="rounded-lg bg-white p-4 ring-1 ring-slate-200" open={r.timeline.length > 0 && r.timeline.length <= 30}>
        <summary className="cursor-pointer font-medium">Event timeline ({r.timeline.length})</summary>
        {r.timeline.length === 0 ? <p className="mt-2 text-sm text-slate-600">No events were recorded.</p> : (
          <div className="mt-3">
            <Table head={['Server time', 'Event', 'Duration', 'Details']}>
              {r.timeline.map((e, i) => (
                <tr key={i}>
                  <Td className="whitespace-nowrap tabular-nums">{formatDateTime(e.occurred_at)}</Td>
                  <Td>{EVENT_LABEL[e.type] ?? e.type}</Td>
                  <Td className="tabular-nums">{e.duration_ms ? secs(Math.round(e.duration_ms / 1000)) : ''}</Td>
                  <Td className="text-xs text-slate-600">{e.meta ? Object.entries(e.meta).map(([k, v]) => `${k}: ${String(v)}`).join(', ') : ''}</Td>
                </tr>
              ))}
            </Table>
            <p className="mt-2 text-xs text-slate-500">Times are when the server received each event; events sent in one batch share a time.</p>
          </div>
        )}
      </details>

      <details className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
        <summary className="cursor-pointer font-medium">Answer changes ({r.answer_changes.length})</summary>
        <ol className="mt-2 space-y-0.5 text-sm">
          {r.answer_changes.map((c, i) => (
            <li key={i} className="tabular-nums">{formatDateTime(c.saved_at)} · Question {c.question_position ?? '?'}: {c.choice ? `chose ${c.choice}` : 'cleared'}</li>
          ))}
        </ol>
      </details>
    </section>
  );
}
