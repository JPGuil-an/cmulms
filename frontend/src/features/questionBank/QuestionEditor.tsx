import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '@/api/client';
import { bankApi, type QuestionInput } from '@/api/quizzes';
import type { Question, QuestionType } from '@/api/types';
import { toast } from '@/components/toast';
import { Alert, Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';

type Opt = { body: string; is_correct: boolean };
const LETTERS = 'ABCDEFGHIJ';
const blank = (): QuestionInput => ({
  type: 'single', body: '', points: 1, difficulty: null, explanation: null,
  options: [{ body: '', is_correct: true }, { body: '', is_correct: false }, { body: '', is_correct: false }, { body: '', is_correct: false }],
});
const TF: Opt[] = [{ body: 'True', is_correct: true }, { body: 'False', is_correct: false }];

export function QuestionEditor({ open, onClose, poolId, question }: { open: boolean; onClose: () => void; poolId: number; question?: Question }) {
  const qc = useQueryClient();
  const [v, setV] = useState<QuestionInput>(blank());
  const [error, setError] = useState('');
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const key = open ? String(question?.id ?? 'new') : null;
  if (key !== openedFor) {
    setOpenedFor(key);
    setError('');
    setV(question ? {
      type: question.type, body: question.body, points: Number(question.points), difficulty: question.difficulty,
      explanation: question.explanation, options: question.options.map((o) => ({ body: o.body, is_correct: o.is_correct })),
    } : blank());
  }

  const set = (patch: Partial<QuestionInput>) => setV((old) => ({ ...old, ...patch }));
  const setOpt = (i: number, patch: Partial<Opt>) => set({ options: v.options.map((o, k) => (k === i ? { ...o, ...patch } : o)) });
  const markCorrect = (i: number) => set({ options: v.options.map((o, k) => ({ ...o, is_correct: k === i })) });
  const setType = (type: QuestionType) => set({ type, options: type === 'true_false' ? TF : blank().options });

  const save = useMutation({
    mutationFn: () => {
      const body = { ...v, body: v.body.trim(), explanation: v.explanation?.trim() || null, options: v.options.map((o) => ({ ...o, body: o.body.trim() })) };
      return question ? bankApi.updateQuestion(question.id, body) : bankApi.createQuestion(poolId, body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pool', poolId] });
      toast.success(question ? 'Question saved.' : 'Question added.');
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? (Object.values(e.errors)[0]?.[0] ?? e.message) : 'Could not save.'),
  });

  const validate = () => {
    if (!v.body.trim()) return 'Write the question.';
    if (v.options.some((o) => !o.body.trim())) return 'Fill in every option, or remove the empty ones.';
    if (v.options.filter((o) => o.is_correct).length !== 1) return 'Mark exactly one option as correct.';
    if (!(v.points > 0 && v.points <= 100)) return 'Points must be between 0.01 and 100.';
    return '';
  };

  return (
    <Modal open={open} onClose={onClose} wide title={question ? 'Edit question' : 'New question'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" form="question-form" loading={save.isPending}>Save</Button></>}>
      <form id="question-form" noValidate className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const msg = validate();
        setError(msg);
        if (!msg) save.mutate();
      }}>
        {error && <Alert>{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Type">{(id) => (
            <Select id={id} value={v.type} onChange={(e) => setType(e.target.value as QuestionType)}>
              <option value="single">Multiple choice (one answer)</option>
              <option value="true_false">True / false</option>
            </Select>
          )}</Field>
          <Field label="Points">{(id) => <Input id={id} type="number" min={0.01} max={100} step={0.5} value={v.points} onChange={(e) => set({ points: Number(e.target.value) })} />}</Field>
          <Field label="Difficulty">{(id) => (
            <Select id={id} value={v.difficulty ?? ''} onChange={(e) => set({ difficulty: (e.target.value || null) as QuestionInput['difficulty'] })}>
              <option value="">Not set</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
            </Select>
          )}</Field>
        </div>
        <Field label="Question">{(id) => <Textarea id={id} rows={3} value={v.body} onChange={(e) => set({ body: e.target.value })} maxLength={5000} />}</Field>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-700">Options (select the correct one)</legend>
          {v.options.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="radio" name="correct" checked={o.is_correct} onChange={() => markCorrect(i)}
                aria-label={`Option ${LETTERS[i]} is correct`} className="h-4 w-4" />
              <span className="w-5 text-sm font-medium text-slate-500" aria-hidden="true">{LETTERS[i]}.</span>
              <Input value={o.body} onChange={(e) => setOpt(i, { body: e.target.value })} readOnly={v.type === 'true_false'}
                aria-label={`Option ${LETTERS[i]}`} maxLength={1000} />
              {v.type === 'single' && v.options.length > 2 && (
                <Button type="button" size="sm" variant="ghost" aria-label={`Remove option ${LETTERS[i]}`}
                  onClick={() => {
                    const rest = v.options.filter((_, k) => k !== i);
                    if (o.is_correct) rest[0] = { ...rest[0], is_correct: true };
                    set({ options: rest });
                  }}>✕</Button>
              )}
            </div>
          ))}
          {v.type === 'single' && v.options.length < 10 && (
            <Button type="button" size="sm" variant="secondary" onClick={() => set({ options: [...v.options, { body: '', is_correct: false }] })}>Add option</Button>
          )}
          <p className="text-xs text-slate-500">Students see the options in a different random order, so do not write “all of the above”.</p>
        </fieldset>
        <Field label="Explanation (optional, shown after grading if review allows)">
          {(id) => <Textarea id={id} rows={2} value={v.explanation ?? ''} onChange={(e) => set({ explanation: e.target.value })} maxLength={2000} />}
        </Field>
      </form>
    </Modal>
  );
}
