import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { attendanceApi } from '@/api/attendance';
import { ApiError } from '@/api/client';
import type { AttendanceSession } from '@/api/types';
import { toast } from '@/components/toast';
import { Alert, Button, Field, Input, Modal } from '@/components/ui';
import { serverNow } from '@/lib/serverClock';
import { isoToManilaInput, manilaInputToIso } from '@/lib/time';
import { sessionPath } from './shared';

const schema = z.object({
  title: z.string().trim().min(1, 'Enter a title.').max(200),
  opens_at: z.string().min(1, 'Choose when check-in opens.'),
  closes_at: z.string().min(1, 'Choose when check-in closes.'),
  use_late: z.boolean(),
  late_after: z.string().optional(),
  requires_code: z.boolean(),
  rotates: z.boolean(),
  code_rotates_minutes: z.string().optional(),
}).superRefine((v, ctx) => {
  // datetime-local values in the same zone compare correctly as strings.
  if (v.opens_at && v.closes_at && v.closes_at <= v.opens_at) {
    ctx.addIssue({ code: 'custom', path: ['closes_at'], message: 'Closing time must be after the opening time.' });
  }
  if (v.use_late) {
    if (!v.late_after) ctx.addIssue({ code: 'custom', path: ['late_after'], message: 'Choose the late threshold.' });
    else if (v.late_after < v.opens_at || v.late_after > v.closes_at) {
      ctx.addIssue({ code: 'custom', path: ['late_after'], message: 'The late threshold must be within the check-in window.' });
    }
  }
  if (v.requires_code && v.rotates) {
    const n = Number(v.code_rotates_minutes);
    if (!Number.isInteger(n) || n < 1 || n > 120) {
      ctx.addIssue({ code: 'custom', path: ['code_rotates_minutes'], message: 'Enter 1 to 120 minutes.' });
    }
  }
});
type Values = z.infer<typeof schema>;

const inMinutes = (min: number) => isoToManilaInput(new Date(serverNow() + min * 60_000).toISOString());

export function SessionForm({ open, onClose, courseId, session }: {
  open: boolean; onClose: () => void; courseId: number; session?: AttendanceSession;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { register, handleSubmit, reset, watch, setError, formState: { errors } } = useForm<Values>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (!open) return;
    reset(session ? {
      title: session.title,
      opens_at: isoToManilaInput(session.opens_at),
      closes_at: isoToManilaInput(session.closes_at),
      use_late: !!session.late_after,
      late_after: isoToManilaInput(session.late_after),
      requires_code: session.requires_code,
      rotates: !!session.code_rotates_minutes,
      code_rotates_minutes: session.code_rotates_minutes ? String(session.code_rotates_minutes) : '5',
    } : {
      title: '', opens_at: inMinutes(0), closes_at: inMinutes(60), use_late: true, late_after: inMinutes(15),
      requires_code: true, rotates: false, code_rotates_minutes: '5',
    });
  }, [open, session, reset]);

  const save = useMutation({
    mutationFn: (v: Values) => {
      const body = {
        title: v.title,
        opens_at: manilaInputToIso(v.opens_at)!,
        closes_at: manilaInputToIso(v.closes_at)!,
        late_after: v.use_late ? manilaInputToIso(v.late_after ?? '') : null,
        requires_code: v.requires_code,
        code_rotates_minutes: v.requires_code && v.rotates ? Number(v.code_rotates_minutes) : null,
      };
      return session ? attendanceApi.update(session.id, body) : attendanceApi.create(courseId, body);
    },
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ['attendance'] });
      qc.invalidateQueries({ queryKey: ['activities', courseId] });
      toast.success(session ? 'Session updated.' : 'Attendance session created. Students have been notified.');
      onClose();
      if (!session) navigate(sessionPath(s));
    },
    onError: (e) => {
      if (e instanceof ApiError) {
        Object.entries(e.errors).forEach(([k, m]) => setError(k as keyof Values, { message: m[0] }));
      }
    },
  });

  const useLate = watch('use_late');
  const requiresCode = watch('requires_code');
  const rotates = watch('rotates');
  const generic = save.error instanceof ApiError && !Object.keys(save.error.errors).length ? save.error.message : null;

  return (
    <Modal open={open} onClose={onClose} title={session ? 'Edit attendance session' : 'New attendance session'}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" form="session-form" loading={save.isPending}>{session ? 'Save' : 'Create session'}</Button>
      </>}>
      <form id="session-form" noValidate className="space-y-4" onSubmit={handleSubmit((v) => save.mutate(v))}>
        {generic && <Alert>{generic}</Alert>}
        <Field label="Title" error={errors.title?.message}>
          {(id, d) => <Input id={id} aria-describedby={d} {...register('title')} placeholder="e.g. Lecture: Week 3" invalid={!!errors.title} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Opens (Philippine time)" error={errors.opens_at?.message}>
            {(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" {...register('opens_at')} invalid={!!errors.opens_at} />}
          </Field>
          <Field label="Closes" error={errors.closes_at?.message}>
            {(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" {...register('closes_at')} invalid={!!errors.closes_at} />}
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" {...register('use_late')} /> Mark check-ins after a set time as <strong>late</strong>
        </label>
        {useLate && (
          <Field label="Late after" error={errors.late_after?.message}>
            {(id, d) => <Input id={id} aria-describedby={d} type="datetime-local" {...register('late_after')} invalid={!!errors.late_after} />}
          </Field>
        )}
        <fieldset className="space-y-2 rounded-md border p-3">
          <legend className="px-1 text-sm font-medium">Access code</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" {...register('requires_code')} /> Require a 6-character code shown in class
          </label>
          {requiresCode && (
            <>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" {...register('rotates')} /> Change the code every
                <Input type="number" min={1} max={120} className="w-20" aria-label="Minutes between code changes"
                  disabled={!rotates} {...register('code_rotates_minutes')} /> minutes
              </label>
              {errors.code_rotates_minutes && <p className="text-sm text-red-700">{errors.code_rotates_minutes.message}</p>}
              <p className="text-xs text-slate-500">A rotating code makes it harder to share the code with students who are not in the room.</p>
            </>
          )}
        </fieldset>
      </form>
    </Modal>
  );
}
