import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { ApiError } from '@/api/client';
import { coursesApi, lookupApi } from '@/api/courses';
import type { Course } from '@/api/types';
import { useAuth } from '@/app/auth';
import { Alert, Button, Field, Input, Modal, Select } from '@/components/ui';
import { toast } from '@/components/toast';

const schema = z.object({
  code: z.string().trim().min(1, 'Required').max(32),
  title: z.string().trim().min(1, 'Required').max(255),
  description: z.string().max(5000).optional(),
  term_id: z.string().optional(),
  teacher_id: z.string().optional(),
});
type Values = z.infer<typeof schema>;

export function CourseFormDialog({ open, onClose, course }: { open: boolean; onClose: () => void; course?: Course }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const terms = useQuery({ queryKey: ['terms'], queryFn: lookupApi.terms, enabled: open });
  const teachers = useQuery({ queryKey: ['teachers'], queryFn: lookupApi.teachers, enabled: open && isAdmin && !course });
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (open) {
      reset({
        code: course?.code ?? '', title: course?.title ?? '', description: course?.description ?? '',
        term_id: course?.term?.id ? String(course.term.id) : '', teacher_id: '',
      });
    }
  }, [open, course, reset]);

  const m = useMutation({
    mutationFn: (v: Values) => {
      const body = {
        code: v.code, title: v.title, description: v.description || null,
        term_id: v.term_id ? Number(v.term_id) : null,
        ...(isAdmin && !course && v.teacher_id ? { teacher_id: Number(v.teacher_id) } : {}),
      };
      return course ? coursesApi.update(course.id, body) : coursesApi.create(body);
    },
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: ['courses'] });
      qc.setQueryData(['course', c.id], c);
      toast.success(course ? 'Course updated.' : 'Course created.');
      onClose();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 422) {
        Object.entries(e.errors).forEach(([k, v]) => setError(k as keyof Values, { message: v[0] }));
      }
    },
  });

  return (
    <Modal open={open} onClose={onClose} title={course ? 'Edit course' : 'New course'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="course-form" loading={m.isPending}>Save</Button></>}>
      <form id="course-form" onSubmit={handleSubmit((v) => m.mutate(v))} className="space-y-4" noValidate>
        {m.error && !(m.error instanceof ApiError && m.error.status === 422) && <Alert>{m.error.message}</Alert>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Code" error={errors.code?.message}>{(id) => <Input id={id} placeholder="IT 221" {...register('code')} />}</Field>
          <div className="sm:col-span-2">
            <Field label="Title" error={errors.title?.message}>{(id) => <Input id={id} {...register('title')} />}</Field>
          </div>
        </div>
        <Field label="Term" error={errors.term_id?.message} hint="Defaults to the current term.">
          {(id) => (
            <Select id={id} {...register('term_id')}>
              <option value="">Current term</option>
              {terms.data?.map((t) => <option key={t.id} value={t.id}>{t.name}{t.is_current ? ' (current)' : ''}</option>)}
            </Select>
          )}
        </Field>
        {isAdmin && !course && (
          <Field label="Owner (teacher)" hint="Leave blank to own it yourself.">
            {(id) => (
              <Select id={id} {...register('teacher_id')}>
                <option value="">Me</option>
                {teachers.data?.map((t) => <option key={t.id} value={t.id}>{t.full_name} ({t.id_number})</option>)}
              </Select>
            )}
          </Field>
        )}
        <Field label="Description">
          {(id) => <textarea id={id} rows={3} className="block w-full rounded-md border-0 px-3 py-2 text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-600" {...register('description')} />}
        </Field>
      </form>
    </Modal>
  );
}
