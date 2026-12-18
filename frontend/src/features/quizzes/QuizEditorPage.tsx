import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { gradesApi } from '@/api/assignments';
import { bankApi, quizApi, type QuizInput } from '@/api/quizzes';
import type { Quiz, ReviewWhen } from '@/api/types';
import { toast } from '@/components/toast';
import { Alert, Button, Card, Field, Input, PageHeader, PageLoader, Select, Textarea } from '@/components/ui';
import { isoToManilaInput, manilaInputToIso } from '@/lib/time';

type Rule = { pool_id: number; pick_count: number; points_override: string };
type Form = {
  title: string; instructions: string; opens_at: string; closes_at: string; time_limit_minutes: string; max_attempts: string;
  scoring_method: Quiz['scoring_method']; shuffle_questions: boolean; shuffle_options: boolean;
  camera_required: boolean; fullscreen_required: boolean; desktop_only: boolean;
  violation_policy: Quiz['violation_policy']; violation_threshold: string;
  show_score: ReviewWhen; show_answers: ReviewWhen; rules: Rule[]; grade_category_id: string;
};

const empty: Form = {
  title: '', instructions: '', opens_at: '', closes_at: '', time_limit_minutes: '30', max_attempts: '1', scoring_method: 'highest',
  shuffle_questions: true, shuffle_options: true, camera_required: false, fullscreen_required: false, desktop_only: false,
  violation_policy: 'log_only', violation_threshold: '', show_score: 'immediately', show_answers: 'after_close', rules: [], grade_category_id: '',
};

function fromQuiz(q: Quiz): Form {
  return {
    title: q.title, instructions: q.instructions ?? '', opens_at: isoToManilaInput(q.opens_at), closes_at: isoToManilaInput(q.closes_at),
    time_limit_minutes: q.time_limit_minutes ? String(q.time_limit_minutes) : '', max_attempts: String(q.max_attempts),
    scoring_method: q.scoring_method, shuffle_questions: q.shuffle_questions, shuffle_options: q.shuffle_options,
    camera_required: q.camera_required, fullscreen_required: q.fullscreen_required, desktop_only: q.desktop_only,
    violation_policy: q.violation_policy, violation_threshold: q.violation_threshold ? String(q.violation_threshold) : '',
    show_score: q.review_settings.show_score, show_answers: q.review_settings.show_answers,
    grade_category_id: q.grade_category_id ? String(q.grade_category_id) : '',
    rules: (q.rules ?? []).map((r) => ({ pool_id: r.pool_id, pick_count: r.pick_count, points_override: r.points_override ?? '' })),
  };
}

export default function QuizEditorPage() {
  const params = useParams();
  const courseId = Number(params.courseId);
  const quizId = params.quizId ? Number(params.quizId) : null;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const quizQ = useQuery({ queryKey: ['quiz', quizId], queryFn: () => quizApi.get(quizId!), enabled: !!quizId });
  const poolsQ = useQuery({ queryKey: ['pools', courseId], queryFn: () => bankApi.pools(courseId) });
  const catsQ = useQuery({ queryKey: ['grade-categories', courseId], queryFn: () => gradesApi.categories(courseId) });
  const [f, setF] = useState<Form>(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (p: Partial<Form>) => setF((o) => ({ ...o, ...p }));

  useEffect(() => { if (quizQ.data) setF(fromQuiz(quizQ.data)); }, [quizQ.data]);

  const quiz = quizQ.data;
  const locked = (quiz?.attempts_count ?? 0) > 0;

  const save = useMutation({
    mutationFn: (publish: boolean | undefined) => {
      const body: QuizInput = {
        title: f.title.trim(), instructions: f.instructions.trim() || null,
        opens_at: f.opens_at ? manilaInputToIso(f.opens_at) : null, closes_at: f.closes_at ? manilaInputToIso(f.closes_at) : null,
        time_limit_minutes: f.time_limit_minutes ? Number(f.time_limit_minutes) : null, max_attempts: Number(f.max_attempts),
        scoring_method: f.scoring_method, shuffle_questions: f.shuffle_questions, shuffle_options: f.shuffle_options,
        camera_required: f.camera_required, fullscreen_required: f.fullscreen_required, desktop_only: f.desktop_only,
        violation_policy: f.violation_policy, violation_threshold: f.violation_policy === 'auto_submit' ? Number(f.violation_threshold) || null : null,
        review_settings: { show_score: f.show_score, show_answers: f.show_answers },
        grade_category_id: f.grade_category_id ? Number(f.grade_category_id) : null,
        ...(locked ? {} : { rules: f.rules.map((r) => ({ pool_id: r.pool_id, pick_count: r.pick_count, points_override: r.points_override === '' ? null : r.points_override })) }),
        ...(publish === undefined ? {} : { is_published: publish }),
      };
      return quizId ? quizApi.update(quizId, body) : quizApi.create(courseId, body);
    },
    onSuccess: (q) => {
      qc.invalidateQueries({ queryKey: ['quizzes', courseId] });
      qc.invalidateQueries({ queryKey: ['quiz', q.id] });
      toast.success(q.is_published ? 'Quiz saved and published.' : 'Quiz saved as a draft.');
      navigate(`/courses/${courseId}/quizzes/${q.id}`);
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k.split('.')[0], v.join(' ')])));
    },
  });

  if (quizQ.isLoading || poolsQ.isLoading) return <PageLoader />;
  const pools = poolsQ.data ?? [];
  const unused = pools.filter((p) => !f.rules.some((r) => r.pool_id === p.id));
  const totalQuestions = f.rules.reduce((n, r) => n + r.pick_count, 0);
  const submit = (publish?: boolean) => {
    const e: Record<string, string> = {};
    if (!f.title.trim()) e.title = 'Enter a title.';
    if (f.opens_at && f.closes_at && f.closes_at <= f.opens_at) e.closes_at = 'The closing time must be after the opening time.';
    if (f.violation_policy === 'auto_submit' && !(Number(f.violation_threshold) >= 1)) e.violation_threshold = 'Enter how many violations trigger an automatic submit.';
    if (publish && f.rules.length === 0) e.rules = 'Add at least one question pool before publishing.';
    setErrors(e);
    if (!Object.keys(e).length) save.mutate(publish);
  };
  const check = (k: keyof Form, label: string, hint?: string) => (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-0.5" checked={f[k] as boolean} onChange={(e) => set({ [k]: e.target.checked } as Partial<Form>)} />
      <span>{label}{hint && <span className="block text-xs text-slate-500">{hint}</span>}</span>
    </label>
  );

  return (
    <>
      <div className="mb-2"><Link to={quiz ? `/courses/${courseId}/quizzes/${quiz.id}` : `/courses/${courseId}?tab=quizzes`} className="text-sm text-brand-700 hover:underline">← Back</Link></div>
      <PageHeader title={quiz ? `Edit: ${quiz.title}` : 'New quiz'} />
      <form noValidate className="max-w-3xl space-y-6" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {save.error && !Object.keys(errors).length && <Alert>{save.error.message}</Alert>}

        <Card className="space-y-4 p-5">
          <Field label="Title" error={errors.title}>{(id, d) => <Input id={id} aria-describedby={d} value={f.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} invalid={!!errors.title} />}</Field>
          <Field label="Instructions (optional)">{(id) => <Textarea id={id} rows={3} value={f.instructions} onChange={(e) => set({ instructions: e.target.value })} />}</Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Opens (Philippine time, optional)">{(id) => <Input id={id} type="datetime-local" value={f.opens_at} onChange={(e) => set({ opens_at: e.target.value })} />}</Field>
            <Field label="Closes (optional)" error={errors.closes_at}>{(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" value={f.closes_at} onChange={(e) => set({ closes_at: e.target.value })} invalid={!!errors.closes_at} />}</Field>
            <Field label="Time limit (minutes)" hint="Leave empty for no limit. An attempt never runs past the closing time." error={errors.time_limit_minutes}>
              {(id, d) => <Input id={id} aria-describedby={d} type="number" min={1} max={600} value={f.time_limit_minutes} onChange={(e) => set({ time_limit_minutes: e.target.value })} />}
            </Field>
            <Field label="Attempts allowed" error={errors.max_attempts}>{(id, d) => <Input id={id} aria-describedby={d} type="number" min={1} max={20} value={f.max_attempts} onChange={(e) => set({ max_attempts: e.target.value })} />}</Field>
            <Field label="Score kept when there are several attempts">{(id) => (
              <Select id={id} value={f.scoring_method} onChange={(e) => set({ scoring_method: e.target.value as Form['scoring_method'] })}>
                <option value="highest">Highest</option><option value="last">Last</option><option value="average">Average</option>
              </Select>
            )}</Field>
            <Field label="Grade category" hint="Where this quiz counts in the gradebook.">{(id, d) => (
              <Select id={id} aria-describedby={d} value={f.grade_category_id} onChange={(e) => set({ grade_category_id: e.target.value })}>
                <option value="">None</option>
                {catsQ.data?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.weight}%)</option>)}
              </Select>
            )}</Field>
          </div>
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">Questions</h2>
          {locked && <Alert tone="info">Students have started this quiz, so its questions cannot change.</Alert>}
          {errors.rules && <Alert>{errors.rules}</Alert>}
          {pools.length === 0 && <p className="text-sm text-slate-600">This course has no question pools yet. <Link className="text-brand-700 underline" to={`/courses/${courseId}?tab=bank`}>Create one in the question bank.</Link></p>}
          {f.rules.map((r, i) => {
            const pool = pools.find((p) => p.id === r.pool_id);
            const short = pool && (pool.questions_count ?? 0) < r.pick_count;
            return (
              <div key={r.pool_id} className="flex flex-wrap items-end gap-3">
                <p className="min-w-48 flex-1 text-sm">Pick from <strong>{pool?.name ?? `Pool #${r.pool_id}`}</strong>
                  <span className={short ? 'block text-xs text-red-700' : 'block text-xs text-slate-500'}>{pool?.questions_count ?? 0} questions in pool</span></p>
                <Field label="How many">{(id) => <Input id={id} type="number" min={1} max={200} className="w-24" disabled={locked} value={r.pick_count}
                  onChange={(e) => set({ rules: f.rules.map((x, k) => (k === i ? { ...x, pick_count: Number(e.target.value) } : x)) })} />}</Field>
                <Field label="Points each (optional)">{(id) => <Input id={id} type="number" min={0} max={100} step={0.5} className="w-28" disabled={locked} placeholder="as set" value={r.points_override}
                  onChange={(e) => set({ rules: f.rules.map((x, k) => (k === i ? { ...x, points_override: e.target.value } : x)) })} />}</Field>
                {!locked && <Button type="button" variant="ghost" size="sm" onClick={() => set({ rules: f.rules.filter((_, k) => k !== i) })}>Remove</Button>}
              </div>
            );
          })}
          {!locked && unused.length > 0 && (
            <Select aria-label="Add a question pool" value="" className="max-w-sm"
              onChange={(e) => e.target.value && set({ rules: [...f.rules, { pool_id: Number(e.target.value), pick_count: 1, points_override: '' }] })}>
              <option value="">+ Add a question pool…</option>
              {unused.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.questions_count ?? 0})</option>)}
            </Select>
          )}
          <p className="text-sm text-slate-600">Each attempt has {totalQuestions} question{totalQuestions === 1 ? '' : 's'}, drawn at random.</p>
          {check('shuffle_questions', 'Shuffle question order')}
          {check('shuffle_options', 'Shuffle the options of each question', 'True/false questions keep True first.')}
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">After submitting, students see</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Their score">{(id) => <Select id={id} value={f.show_score} onChange={(e) => set({ show_score: e.target.value as ReviewWhen })}>
              <option value="immediately">Right away</option><option value="after_close">After the quiz closes</option><option value="never">Never</option></Select>}</Field>
            <Field label="Correct answers">{(id) => <Select id={id} value={f.show_answers} onChange={(e) => set({ show_answers: e.target.value as ReviewWhen })}>
              <option value="immediately">Right away</option><option value="after_close">After the quiz closes</option><option value="never">Never</option></Select>}</Field>
          </div>
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">Exam integrity</h2>
          <p className="text-sm text-slate-600">Students see exactly what is recorded before they start. Camera, full-screen and focus tracking are added to the exam screen in the next release; these settings are saved now.</p>
          {check('camera_required', 'Require the camera', 'The video stays on the student\'s device; only events such as "no face" are sent.')}
          {check('fullscreen_required', 'Require full screen')}
          {check('desktop_only', 'Desktop or laptop only')}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="When a student leaves the exam window">{(id) => (
              <Select id={id} value={f.violation_policy} onChange={(e) => set({ violation_policy: e.target.value as Form['violation_policy'] })}>
                <option value="log_only">Only record it</option><option value="warn">Record it and warn the student</option><option value="auto_submit">Submit automatically after several times</option>
              </Select>
            )}</Field>
            {f.violation_policy === 'auto_submit' && (
              <Field label="Submit after this many times" error={errors.violation_threshold}>{(id, d) => <Input id={id} aria-describedby={d} type="number" min={1} max={100} value={f.violation_threshold} onChange={(e) => set({ violation_threshold: e.target.value })} />}</Field>
            )}
          </div>
        </Card>

        <div className="flex flex-wrap gap-2">
          {quiz?.is_published ? (
            <Button type="submit" loading={save.isPending}>Save changes</Button>
          ) : (
            <>
              <Button type="button" loading={save.isPending && save.variables === true} onClick={() => submit(true)}>Save and publish</Button>
              <Button type="submit" variant="secondary" loading={save.isPending && save.variables === undefined}>Save draft</Button>
            </>
          )}
        </div>
      </form>
    </>
  );
}
