import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { authApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { LogoMark } from '@/app/AppLayout';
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#e9edf2] bg-[radial-gradient(circle_at_20%_20%,#dbe7f3_0,transparent_45%),radial-gradient(circle_at_80%_80%,#e3ecf5_0,transparent_40%)] px-4 py-10">
      <main id="main" className="w-full max-w-[420px] rounded-lg border border-line bg-white px-8 py-9 shadow-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <LogoMark className="h-14 w-14" />
          <p className="mt-3 text-sm text-slate-600">Central Mindanao University</p>
          <h1 className="text-[1.4rem] font-bold text-ink">Log in to CMU CISC LMS</h1>
        </div>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {error && <Alert tone={error.tone}>{error.text}</Alert>}
          <Field label="ID number" error={errors.id_number?.message}>
            {(id, d) => <Input id={id} aria-describedby={d} autoComplete="username" autoFocus invalid={!!errors.id_number} {...register('id_number')} />}
          </Field>
          <Field label="Password" error={errors.password?.message}>
            {(id, d) => <Input id={id} aria-describedby={d} type="password" autoComplete="current-password" invalid={!!errors.password} {...register('password')} />}
          </Field>
          <Button type="submit" className="w-full py-2" loading={isSubmitting}>Log in</Button>
        </form>
        <p className="mt-5 text-sm text-slate-600">
          <strong className="font-semibold text-ink">Forgot your password?</strong> Ask your teacher or the CISC administrator to reset it.
        </p>
        <div className="mt-6 border-t border-line pt-4 text-sm">
          <a href="/privacy">Privacy notice</a>
        </div>
      </main>
      <p className="mt-6 text-sm text-slate-600">College of Information Sciences and Computing</p>
    </div>
  );
}
