import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { assignmentApi, fileHref } from '@/api/assignments';
import type { Assignment, Submission, SubmissionFile, SubmissionRow } from '@/api/types';
import { Countdown } from '@/components/Countdown';
import { toast } from '@/components/toast';
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, PageLoader, Table, Td, Textarea } from '@/components/ui';
import { formatSize } from '@/features/posts/AttachmentList';
import { formatDateTime } from '@/lib/time';
import { serverNow } from '@/lib/serverClock';
import { AssignmentFormDialog } from './AssignmentFormDialog';
import { latePolicyText, scoreText, submissionBadge } from './shared';

export default function AssignmentPage() {
  const params = useParams();
  const courseId = Number(params.courseId);
  const id = Number(params.assignmentId);
  const q = useQuery({ queryKey: ['assignment', id], queryFn: () => assignmentApi.get(id) });

  if (q.isLoading) return <PageLoader />;
  if (q.error) {
    const s = q.error instanceof ApiError ? q.error.status : 0;
    return <Alert title={s === 403 ? 'No access' : s === 404 ? 'Not found' : 'Error'}>{s === 403 ? 'This assignment is not available to you.' : q.error.message}</Alert>;
  }
  const a = q.data!;
  return a.can.manage ? <TeacherView a={a} courseId={courseId} /> : <StudentView a={a} courseId={courseId} />;
}

function Details({ a }: { a: Assignment }) {
  return (
    <Card className="space-y-3 p-5">
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="text-slate-500">Due</dt><dd className="font-medium">{a.due_at ? formatDateTime(a.due_at) : 'No due date'}
          {a.due_at && !a.is_past_due && <div><Countdown dueAt={a.due_at} className="text-xs" /></div>}</dd></div>
        <div><dt className="text-slate-500">Points</dt><dd className="font-medium">{a.max_points}</dd></div>
        <div><dt className="text-slate-500">Late work</dt><dd>{latePolicyText(a)}</dd></div>
      </dl>
      {a.instructions && <p className="whitespace-pre-wrap border-t pt-3 text-slate-800">{a.instructions}</p>}
    </Card>
  );
}

function FileLinks({ files }: { files?: SubmissionFile[] }) {
  if (!files?.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Submitted files">
      {files.map((f) => (
        <li key={f.id}>
          <a href={fileHref(f.url)} download={f.name} className="inline-flex max-w-xs items-center gap-2 rounded-md bg-slate-50 px-3 py-1.5 text-sm ring-1 ring-slate-200 hover:bg-slate-100">
            <span aria-hidden="true">📄</span><span className="truncate">{f.name}</span><span className="shrink-0 text-xs text-slate-500">{formatSize(f.size)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function StudentView({ a, courseId }: { a: Assignment; courseId: number }) {
  const s = a.my_submission ?? null;
  return (
    <>
      <PageHeader title={a.title} subtitle={<Link to={`/courses/${courseId}?tab=assignments`} className="hover:underline">← Assignments</Link>} />
      <div className="space-y-5">
        <Details a={a} />
        {s && <MySubmission a={a} s={s} />}
        <SubmitBox a={a} s={s} />
      </div>
    </>
  );
}

function MySubmission({ a, s }: { a: Assignment; s: Submission }) {
  return (
    <Card className="space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Your submission</h2>
        {submissionBadge(s, a)}
      </div>
      {s.submitted_at && <p className="text-sm text-slate-600">Submitted {formatDateTime(s.submitted_at)} (server time){s.version > 1 ? ` · version ${s.version}` : ''}
        {s.is_late && <> · {s.late_days} day{s.late_days === 1 ? '' : 's'} late</>}</p>}
      <FileLinks files={s.files} />
      {s.text && <p className="whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm">{s.text}</p>}
      {s.graded_at && (
        <div className="rounded-md bg-green-50 p-3 text-sm ring-1 ring-green-200">
          <p className="font-medium">Score: {scoreText(s, a.max_points)}</p>
          {s.feedback && <p className="mt-1 whitespace-pre-wrap">{s.feedback}</p>}
        </div>
      )}
    </Card>
  );
}

function SubmitBox({ a, s }: { a: Assignment; s: Submission | null }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const submit = useMutation({
    mutationFn: () => assignmentApi.submit(a.id, files, text, setProgress),
    onSuccess: () => {
      toast.success('Submitted. Your submission time was recorded by the server.');
      setFiles([]); setText(''); if (fileRef.current) fileRef.current.value = '';
      qc.invalidateQueries({ queryKey: ['assignment', a.id] });
      qc.invalidateQueries({ queryKey: ['assignments', a.course_id] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onSettled: () => setProgress(null),
  });

  if (s?.graded_at) return null;
  if (!a.is_open) return <Alert tone="warning">Submissions for this assignment are closed.</Alert>;
  if (s?.submitted_at && !a.allow_resubmit) return <Alert tone="info">This assignment allows one submission.</Alert>;

  const maxBytes = a.max_file_mb * 1024 * 1024;
  const ext = (f: File) => f.name.split('.').pop()?.toLowerCase() ?? '';
  const bad = files.filter((f) => f.size > maxBytes || !a.accepted_extensions.includes(ext(f)));
  const tooMany = files.length > a.max_files;
  const late = a.due_at && serverNow() > new Date(a.due_at).getTime();
  const lateDays = late ? Math.ceil((serverNow() - new Date(a.due_at!).getTime()) / 86_400_000) : 0;
  const errors = submit.error instanceof ApiError ? Object.values(submit.error.errors).flat() : [];

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!files.length && !text.trim()) return;
    submit.mutate();
  };

  return (
    <Card className="p-5">
      <form onSubmit={onSubmit} className="space-y-4">
        <h2 className="font-semibold">{s?.submitted_at ? 'Resubmit' : 'Submit your work'}</h2>
        {s?.submitted_at && <p className="text-sm text-slate-600">A new submission replaces your earlier files.</p>}
        {late && (
          <Alert tone="warning">
            The due time has passed. This will be recorded as late ({lateDays} day{lateDays === 1 ? '' : 's'})
            {a.late_policy.penalty_per_day > 0 ? `, with about ${Math.min(100, lateDays * a.late_policy.penalty_per_day)}% off your score` : ''}. The server decides the final lateness when you submit.
          </Alert>
        )}
        <Field label={`Files (up to ${a.max_files}, ${a.max_file_mb} MB each)`} hint={`Accepted: ${a.accepted_extensions.join(', ')}`}>
          {(id, d) => <Input id={id} aria-describedby={d} ref={fileRef} type="file" multiple accept={a.accepted_extensions.map((x) => `.${x}`).join(',')}
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />}
        </Field>
        {files.length > 0 && (
          <ul className="space-y-1 text-sm">
            {files.map((f) => (
              <li key={f.name + f.size} className={bad.includes(f) ? 'text-red-700' : 'text-slate-700'}>
                {f.name} · {formatSize(f.size)}{bad.includes(f) && (f.size > maxBytes ? ' — too large' : ' — file type not accepted')}
              </li>
            ))}
          </ul>
        )}
        {tooMany && <Alert>You can attach up to {a.max_files} files.</Alert>}
        <Field label="Text answer (optional)">{(id) => <Textarea id={id} rows={4} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
        {errors.length > 0 ? <Alert>{errors.join(' ')}</Alert> : submit.error && <Alert>{submit.error.message}</Alert>}
        {progress !== null && <div role="progressbar" aria-label="Upload progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="h-2 rounded bg-slate-200"><div className="h-2 rounded bg-brand-600" style={{ width: `${progress}%` }} /></div>}
        <Button type="submit" loading={submit.isPending} disabled={(!files.length && !text.trim()) || bad.length > 0 || tooMany}>
          {s?.submitted_at ? 'Resubmit' : 'Submit'}
        </Button>
      </form>
    </Card>
  );
}

function TeacherView({ a, courseId }: { a: Assignment; courseId: number }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [grading, setGrading] = useState<SubmissionRow | null>(null);
  const rows = useQuery({ queryKey: ['assignment-submissions', a.id], queryFn: () => assignmentApi.submissions(a.id) });
  const remove = useMutation({
    mutationFn: () => assignmentApi.remove(a.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['assignments', courseId] }); toast.success('Assignment deleted.'); nav(`/courses/${courseId}?tab=assignments`); },
    onError: (e) => toast.error(e.message),
  });
  const list = rows.data?.data ?? [];
  const submitted = list.filter((r) => r.submission?.submitted_at).length;
  const graded = list.filter((r) => r.submission?.graded_at).length;

  return (
    <>
      <PageHeader title={a.title}
        subtitle={<><Link to={`/courses/${courseId}?tab=assignments`} className="hover:underline">← Assignments</Link> {!a.is_published && <Badge>Draft</Badge>}</>}
        actions={<>
          <Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button>
          <Button variant="ghost" onClick={() => confirm('Delete this assignment? This cannot be undone.') && remove.mutate()} loading={remove.isPending}>Delete</Button>
        </>} />
      <div className="space-y-5">
        <Details a={a} />
        <section className="space-y-3">
          <h2 className="font-semibold">Submissions <span className="font-normal text-slate-500">· {submitted} of {list.length} submitted, {graded} graded</span></h2>
          {rows.isLoading ? <PageLoader /> : rows.error ? <Alert>{rows.error.message}</Alert> : (
            <Table head={['Student', 'Status', 'Submitted', 'Files', 'Score', '']}
              empty={list.length ? undefined : <p className="p-6 text-center text-sm text-slate-500">No students enrolled.</p>}>
              {list.map((r) => (
                <tr key={r.student.id}>
                  <Td><span className="font-medium">{r.student.full_name}</span><br /><span className="text-xs text-slate-500">{r.student.id_number}</span></Td>
                  <Td>{submissionBadge(r.submission, a)}</Td>
                  <Td className="whitespace-nowrap text-xs">{r.submission?.submitted_at ? formatDateTime(r.submission.submitted_at) : '—'}
                    {r.submission?.is_late && <><br /><span className="text-amber-700">{r.submission.late_days} day(s) late</span></>}</Td>
                  <Td className="text-xs">{r.submission?.files?.length ?? 0}{r.submission?.text ? ' + text' : ''}</Td>
                  <Td className="whitespace-nowrap text-sm tabular-nums">{scoreText(r.submission, a.max_points)}</Td>
                  <Td className="text-right"><Button size="sm" variant="secondary" onClick={() => setGrading(r)}>{r.submission?.graded_at ? 'Edit grade' : 'Grade'}</Button></Td>
                </tr>
              ))}
            </Table>
          )}
        </section>
      </div>
      <AssignmentFormDialog courseId={courseId} open={editing} onClose={() => setEditing(false)} assignment={a} />
      {grading && <GradeDialog a={a} row={grading} onClose={() => setGrading(null)} />}
    </>
  );
}

function GradeDialog({ a, row, onClose }: { a: Assignment; row: SubmissionRow; onClose: () => void }) {
  const qc = useQueryClient();
  const s = row.submission;
  const [score, setScore] = useState(s?.score != null ? String(s.score) : '');
  const [feedback, setFeedback] = useState(s?.feedback ?? '');
  const [penalty, setPenalty] = useState(String(s?.penalty_percent ?? 0));
  const save = useMutation({
    mutationFn: () => assignmentApi.grade(a.id, row.student.id, { score: Number(score), feedback: feedback.trim() || null, penalty_percent: Number(penalty) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['assignment-submissions', a.id] });
      qc.invalidateQueries({ queryKey: ['gradebook', a.course_id] });
      toast.success(`Grade saved for ${row.student.full_name}.`);
      onClose();
    },
  });
  const n = Number(score);
  const valid = score !== '' && n >= 0 && n <= a.max_points && Number(penalty) >= 0 && Number(penalty) <= 100;
  const final = valid ? Math.round(n * (1 - Number(penalty) / 100) * 100) / 100 : null;
  const errs = save.error instanceof ApiError ? Object.values(save.error.errors).flat() : [];

  return (
    <Modal open onClose={onClose} title={`Grade: ${row.student.full_name}`} wide
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate()} disabled={!valid} loading={save.isPending}>Save grade</Button></>}>
      <div className="space-y-4">
        {s?.submitted_at
          ? <p className="text-sm text-slate-600">Submitted {formatDateTime(s.submitted_at)}{s.is_late ? ` · ${s.late_days} day(s) late` : ' · on time'}</p>
          : <Alert tone="info">No online submission. You can still record a grade (for example, work handed in on paper).</Alert>}
        <FileLinks files={s?.files} />
        {s?.text && <p className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm">{s.text}</p>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={`Score (out of ${a.max_points})`}>{(id) => <Input id={id} type="number" min={0} max={a.max_points} step="0.5" value={score} onChange={(e) => setScore(e.target.value)} />}</Field>
          <Field label="Late penalty (%)" hint="Set by the late policy; you may change it.">{(id, d) => <Input id={id} aria-describedby={d} type="number" min={0} max={100} value={penalty} onChange={(e) => setPenalty(e.target.value)} />}</Field>
          <div className="pt-6 text-sm">Final score: <span className="font-semibold tabular-nums">{final ?? '—'}</span></div>
        </div>
        <Field label="Feedback (the student sees this)">{(id) => <Textarea id={id} rows={4} value={feedback} onChange={(e) => setFeedback(e.target.value)} />}</Field>
        {errs.length ? <Alert>{errs.join(' ')}</Alert> : save.error && <Alert>{save.error.message}</Alert>}
      </div>
    </Modal>
  );
}
