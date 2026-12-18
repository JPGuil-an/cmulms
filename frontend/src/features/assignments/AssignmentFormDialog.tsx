import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '@/api/client';
import { assignmentApi, gradesApi } from '@/api/assignments';
import type { Assignment } from '@/api/types';
import { toast } from '@/components/toast';
import { Alert, Button, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { isoToManilaInput, manilaInputToIso } from '@/lib/time';

const schema = z.object({
  title: z.string().trim().min(1, 'Enter a title.').max(200),
  instructions: z.string().max(20000),
  due_at: z.string(),
  max_points: z.coerce.number().min(1, 'At least 1 point.').max(1000),
  allow_resubmit: z.boolean(),
  max_files: z.coerce.number().int().min(1).max(10),
  accept_late: z.boolean(),
  penalty_per_day: z.coerce.number().min(0).max(100),
  max_late_days: z.string(),
  grade_category_id: z.string(),
  is_published: z.boolean(),
}).refine((v) => !v.max_late_days || (Number(v.max_late_days) >= 1 && Number(v.max_late_days) <= 60), { path: ['max_late_days'], message: 'Between 1 and 60 days, or blank for no limit.' });
type Form = z.input<typeof schema>;
type Parsed = z.output<typeof schema>;

export function AssignmentFormDialog({ courseId, open, onClose, assignment }: {
  courseId: number; open: boolean; onClose: () => void; assignment?: Assignment;
}) {
  const qc = useQueryClient();
  const cats = useQuery({ queryKey: ['grade-categories', courseId], queryFn: () => gradesApi.categories(courseId), enabled: open });
  const { register, handleSubmit, reset, watch, setError, formState: { errors } } = useForm<Form, unknown, Parsed>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (!open) return;
    const a = assignment;
    reset({
      title: a?.title ?? '', instructions: a?.instructions ?? '', due_at: isoToManilaInput(a?.due_at),
      max_points: a?.max_points ?? 100, allow_resubmit: a?.allow_resubmit ?? true, max_files: a?.max_files ?? 5,
      accept_late: a?.late_policy.accept_late ?? true, penalty_per_day: a?.late_policy.penalty_per_day ?? 0,
      max_late_days: a?.late_policy.max_late_days ? String(a.late_policy.max_late_days) : '',
      grade_category_id: a?.grade_category_id ? String(a.grade_category_id) : '', is_published: a?.is_published ?? false,
    });
  }, [open, assignment, reset]);

  const save = useMutation({
    mutationFn: (v: Parsed) => {
      const body = {
        title: v.title, instructions: v.instructions || null, due_at: v.due_at ? manilaInputToIso(v.due_at) : null,
        max_points: v.max_points, allow_resubmit: v.allow_resubmit, max_files: v.max_files,
        late_policy: { accept_late: v.accept_late, penalty_per_day: v.accept_late ? v.penalty_per_day : 0, max_late_days: v.accept_late && v.max_late_days ? Number(v.max_late_days) : null },
        grade_category_id: v.grade_category_id ? Number(v.grade_category_id) : null, is_published: v.is_published,
      };
      return assignment ? assignmentApi.update(assignment.id, body) : assignmentApi.create(courseId, body);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['assignments', courseId] });
      qc.invalidateQueries({ queryKey: ['assignment'] });
      toast.success(assignment ? 'Assignment saved.' : 'Assignment created.');
      onClose();
    },
    onError: (e) => {
      if (e instanceof ApiError) {
        Object.entries(e.errors).forEach(([k, m]) => setError((k.startsWith('late_policy.') ? k.slice(12) : k) as keyof Form, { message: m[0] }));
      }
    },
  });

  const acceptLate = watch('accept_late');
  const formId = 'assignment-form';
  return (
    <Modal open={open} onClose={onClose} title={assignment ? 'Edit assignment' : 'New assignment'} wide
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form={formId} loading={save.isPending}>Save</Button></>}>
      <form id={formId} onSubmit={handleSubmit((v) => save.mutate(v))} className="space-y-4" noValidate>
        {save.error && !(save.error instanceof ApiError && Object.keys(save.error.errors).length) && <Alert>{save.error.message}</Alert>}
        <Field label="Title" error={errors.title?.message}>{(id, d) => <Input id={id} aria-describedby={d} invalid={!!errors.title} {...register('title')} />}</Field>
        <Field label="Instructions" error={errors.instructions?.message}>{(id, d) => <Textarea id={id} aria-describedby={d} rows={5} {...register('instructions')} />}</Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Due (Philippine time)" hint="Leave blank for no due date." error={errors.due_at?.message}>{(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" {...register('due_at')} />}</Field>
          <Field label="Points" error={errors.max_points?.message}>{(id, d) => <Input id={id} aria-describedby={d} type="number" min={1} step="0.5" {...register('max_points')} />}</Field>
          <Field label="Grade category" error={errors.grade_category_id?.message}>
            {(id, d) => <Select id={id} aria-describedby={d} {...register('grade_category_id')}>
              <option value="">None</option>
              {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.weight}%)</option>)}
            </Select>}
          </Field>
        </div>
        <fieldset className="rounded-md border p-3">
          <legend className="px-1 text-sm font-medium text-slate-700">Late submissions</legend>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register('accept_late')} /> Accept late work</label>
          {acceptLate && (
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field label="Penalty per day late (%)" hint="Counted per started 24 hours after the due time." error={errors.penalty_per_day?.message}>
                {(id, d) => <Input id={id} aria-describedby={d} type="number" min={0} max={100} step="1" {...register('penalty_per_day')} />}
              </Field>
              <Field label="Stop accepting after (days)" hint="Blank: accept late work any time." error={errors.max_late_days?.message}>
                {(id, d) => <Input id={id} aria-describedby={d} type="number" min={1} max={60} {...register('max_late_days')} />}
              </Field>
            </div>
          )}
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Files per submission" error={errors.max_files?.message}>{(id, d) => <Input id={id} aria-describedby={d} type="number" min={1} max={10} {...register('max_files')} />}</Field>
          <div className="space-y-2 pt-6 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" {...register('allow_resubmit')} /> Allow resubmission before grading</label>
            <label className="flex items-center gap-2"><input type="checkbox" {...register('is_published')} /> Published (visible to students)</label>
          </div>
        </div>
      </form>
    </Modal>
  );
}
