import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { authApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useAuth } from '@/app/auth';
import { Alert, Button, Card, Field, Input, PageHeader } from '@/components/ui';
import { toast } from '@/components/toast';

const schema = z
  .object({
    current_password: z.string().min(1, 'Enter your current password.'),
    password: z.string().min(8, 'At least 8 characters.')
      .regex(/[A-Za-z]/, 'Include at least one letter.').regex(/\d/, 'Include at least one number.'),
    password_confirmation: z.string(),
  })
  .refine((v) => v.password === v.password_confirmation, { path: ['password_confirmation'], message: 'Passwords do not match.' })
  .refine((v) => v.password !== v.current_password, { path: ['password'], message: 'Choose a password different from the current one.' });
type Values = z.infer<typeof schema>;

export default function ChangePasswordPage() {
  const { user, setSession } = useAuth();
  const nav = useNavigate();
  const forced = !!user?.must_change_password;
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = async (v: Values) => {
    try {
      setSession(await authApi.changePassword(v));
      toast.success('Password changed.');
      nav('/', { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) {
        Object.entries(e.errors).forEach(([k, m]) => setError(k as keyof Values, { message: m[0] }));
      } else throw e;
    }
  };

  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="Change password" />
      <Card className="p-6">
        {forced && (
          <div className="mb-4">
            <Alert tone="info">For your security, set a new password before continuing. Your current password is the default one you were given.</Alert>
          </div>
        )}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Field label="Current password" error={errors.current_password?.message}>
            {(id, d) => <Input id={id} aria-describedby={d} type="password" autoComplete="current-password" {...register('current_password')} />}
          </Field>
          <Field label="New password" error={errors.password?.message} hint="At least 8 characters with a letter and a number.">
            {(id, d) => <Input id={id} aria-describedby={d} type="password" autoComplete="new-password" {...register('password')} />}
          </Field>
          <Field label="Confirm new password" error={errors.password_confirmation?.message}>
            {(id, d) => <Input id={id} aria-describedby={d} type="password" autoComplete="new-password" {...register('password_confirmation')} />}
          </Field>
          <Button type="submit" className="w-full" loading={isSubmitting}>Save new password</Button>
        </form>
      </Card>
    </div>
  );
}
