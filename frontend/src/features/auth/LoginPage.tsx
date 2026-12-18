import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { authApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useAuth } from '@/app/auth';
import { Alert, Button, Field, Input } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

const schema = z.object({
  id_number: z.string().trim().min(1, 'Enter your ID number.'),
  password: z.string().min(1, 'Enter your password.'),
});
type Values = z.infer<typeof schema>;

export default function LoginPage() {
  const { user, setSession } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [error, setError] = useState<{ text: string; tone: 'error' | 'warning' } | null>(null);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Values>({ resolver: zodResolver(schema) });

  if (user) return <Navigate to={user.must_change_password ? '/change-password' : '/'} replace />;

  const onSubmit = async (v: Values) => {
    setError(null);
    try {
      const res = await authApi.login(v.id_number, v.password);
      setSession(res);
      const from = (loc.state as { from?: string } | null)?.from;
      nav(res.user.must_change_password ? '/change-password' : from || '/', { replace: true });
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.status === 423) {
        setError({ tone: 'warning', text: `${e.message} Locked until ${formatDateTime(e.data.locked_until as string)}.` });
      } else if (e.status === 422 && typeof e.data.attempts_remaining === 'number') {
        const n = e.data.attempts_remaining;
        setError({ tone: 'error', text: `${e.message} ${n} attempt${n === 1 ? '' : 's'} remaining before your account is locked for 15 minutes.` });
      } else {
        setError({ tone: 'error', text: e.message });
      }
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-700 to-brand-800 px-4">
      <div className="w-full max-w-sm rounded-xl bg-white p-8 shadow-xl">
        <div className="mb-6 text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Central Mindanao University</p>
          <h1 className="mt-1 text-xl font-bold">CISC Learner Management System</h1>
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {error && <Alert tone={error.tone}>{error.text}</Alert>}
          <Field label="ID number" error={errors.id_number?.message}>
            {(id, d) => <Input id={id} aria-describedby={d} autoComplete="username" autoFocus invalid={!!errors.id_number} {...register('id_number')} />}
          </Field>
          <Field label="Password" error={errors.password?.message}>
            {(id, d) => <Input id={id} aria-describedby={d} type="password" autoComplete="current-password" invalid={!!errors.password} {...register('password')} />}
          </Field>
          <Button type="submit" className="w-full" loading={isSubmitting}>Sign in</Button>
        </form>
        <p className="mt-6 text-center text-xs text-slate-500">
          Forgot your password? Ask your teacher or the CISC administrator to reset it.
        </p>
        <p className="mt-2 text-center text-xs"><a href="/privacy" className="text-brand-700 hover:underline">Privacy notice</a></p>
      </div>
    </div>
  );
}
