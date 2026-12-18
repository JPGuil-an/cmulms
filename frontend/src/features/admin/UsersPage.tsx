import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { adminApi } from '@/api/admin';
import { ApiError } from '@/api/client';
import type { Role, User } from '@/api/types';
import { Alert, Badge, Button, Field, Input, Modal, PageHeader, PageLoader, Select, Table, Td } from '@/components/ui';
import { toast } from '@/components/toast';
import { formatDateTime } from '@/lib/time';

export default function UsersPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [locked, setLocked] = useState(false);
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [tempPw, setTempPw] = useState<{ user: User; pw: string } | null>(null);

  const users = useQuery({
    queryKey: ['admin-users', { q, role, locked, page }],
    queryFn: () => adminApi.users({ q: q || undefined, role: role || undefined, locked: locked || undefined, page }),
    placeholderData: keepPreviousData,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-users'] });

  const unlock = useMutation({ mutationFn: adminApi.unlock, onSuccess: () => { refresh(); toast.success('Account unlocked.'); } });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: number; body: Parameters<typeof adminApi.updateUser>[1] }) => adminApi.updateUser(id, body),
    onSuccess: (r) => { refresh(); if (r.temporary_password) setTempPw({ user: r.user, pw: r.temporary_password }); else toast.success('User updated.'); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <>
      <PageHeader title="Users" actions={<Button onClick={() => setCreating(true)}>New user</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <Input className="max-w-xs" placeholder="Search name, ID or email" aria-label="Search users" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <Select className="w-40" aria-label="Role" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}>
          <option value="">All roles</option><option value="admin">Admin</option><option value="teacher">Teacher</option><option value="student">Student</option>
        </Select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} /> Locked only</label>
      </div>
      {users.isLoading ? <PageLoader /> : users.error ? <Alert>{users.error.message}</Alert> : (
        <>
          <Table head={['Name', 'ID number', 'Role', 'Status', 'Last login', 'Actions']}>
            {users.data!.data.map((u) => (
              <tr key={u.id}>
                <Td><span className="font-medium">{u.full_name}</span><br /><span className="text-xs text-slate-500">{u.email}</span></Td>
                <Td className="font-mono text-xs">{u.id_number}</Td>
                <Td>
                  <select aria-label={`Role for ${u.full_name}`} className="rounded px-2 py-1 text-sm ring-1 ring-slate-300" value={u.role}
                    onChange={(e) => confirm(`Change ${u.full_name}'s role to ${e.target.value}?`) && update.mutate({ id: u.id, body: { role: e.target.value as Role } })}>
                    <option value="admin">admin</option><option value="teacher">teacher</option><option value="student">student</option>
                  </select>
                </Td>
                <Td className="space-x-1">
                  {u.is_locked && <Badge tone="red">Locked until {formatDateTime(u.locked_until)}</Badge>}
                  {!u.is_active && <Badge>Disabled</Badge>}
                  {u.must_change_password && <Badge tone="amber">Must change password</Badge>}
                  {u.is_active && !u.is_locked && !u.must_change_password && <Badge tone="green">Active</Badge>}
                </Td>
                <Td>{formatDateTime(u.last_login_at)}</Td>
                <Td className="whitespace-nowrap space-x-1">
                  {u.is_locked && <Button size="sm" onClick={() => unlock.mutate(u.id)}>Unlock</Button>}
                  <Button size="sm" variant="secondary" onClick={() => confirm(`Reset ${u.full_name}'s password?`) && update.mutate({ id: u.id, body: { reset_password: true } })}>Reset password</Button>
                  <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: u.id, body: { is_active: !u.is_active } })}>{u.is_active ? 'Disable' : 'Enable'}</Button>
                </Td>
              </tr>
            ))}
          </Table>
          <Pager page={page} last={users.data!.meta.last_page} total={users.data!.meta.total} onPage={setPage} />
        </>
      )}
      <CreateUserDialog open={creating} onClose={() => setCreating(false)} onCreated={(user, pw) => { refresh(); if (pw) setTempPw({ user, pw }); }} />
      <Modal open={!!tempPw} onClose={() => setTempPw(null)} title="Temporary password" footer={<Button onClick={() => setTempPw(null)}>Done</Button>}>
        <p className="text-sm">Give this password to <strong>{tempPw?.user.full_name}</strong> privately. It is shown only once; they must change it on first login.</p>
        <p className="mt-3 select-all rounded bg-slate-100 p-3 text-center font-mono text-lg">{tempPw?.pw}</p>
      </Modal>
    </>
  );
}

export function Pager({ page, last, total, onPage }: { page: number; last: number; total: number; onPage: (p: number) => void }) {
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-slate-600">
      <span>{total} total</span>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
        <span>Page {page} of {last}</span>
        <Button size="sm" variant="secondary" disabled={page >= last} onClick={() => onPage(page + 1)}>Next</Button>
      </div>
    </div>
  );
}

const userSchema = z.object({
  id_number: z.string().trim().regex(/^[A-Za-z0-9-]{3,32}$/, '3-32 letters, digits or dashes'),
  first_name: z.string().trim().min(1, 'Required'),
  last_name: z.string().trim().min(1, 'Required'),
  email: z.union([z.literal(''), z.string().email('Invalid email')]).optional(),
  role: z.enum(['admin', 'teacher', 'student']),
});
type UserValues = z.infer<typeof userSchema>;

function CreateUserDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (u: User, pw: string | null) => void }) {
  const { register, handleSubmit, reset, setError, formState: { errors } } = useForm<UserValues>({ resolver: zodResolver(userSchema), defaultValues: { role: 'teacher' } });
  const m = useMutation({
    mutationFn: (v: UserValues) => adminApi.createUser({ ...v, email: v.email || null }),
    onSuccess: (r) => { onCreated(r.user, r.temporary_password); reset(); onClose(); },
    onError: (e) => e instanceof ApiError && Object.entries(e.errors).forEach(([k, v]) => setError(k as keyof UserValues, { message: v[0] })),
  });
  return (
    <Modal open={open} onClose={onClose} title="New user"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="user-form" loading={m.isPending}>Create</Button></>}>
      <form id="user-form" className="space-y-4" onSubmit={handleSubmit((v) => m.mutate(v))} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="ID number" error={errors.id_number?.message}>{(id) => <Input id={id} {...register('id_number')} />}</Field>
          <Field label="Role">{(id) => <Select id={id} {...register('role')}><option value="teacher">Teacher</option><option value="student">Student</option><option value="admin">Admin</option></Select>}</Field>
          <Field label="First name" error={errors.first_name?.message}>{(id) => <Input id={id} {...register('first_name')} />}</Field>
          <Field label="Last name" error={errors.last_name?.message}>{(id) => <Input id={id} {...register('last_name')} />}</Field>
        </div>
        <Field label="Email (optional)" error={errors.email?.message}>{(id) => <Input id={id} type="email" {...register('email')} />}</Field>
        <p className="text-xs text-slate-500">A temporary password is generated and shown once.</p>
      </form>
    </Modal>
  );
}
