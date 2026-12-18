import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { bankApi } from '@/api/quizzes';
import type { Course } from '@/api/types';
import { Alert, Button, Field, Input, Modal, PageLoader, Table, Td, Textarea } from '@/components/ui';

/** Course tab (staff only): the course's question pools. */
export function QuestionBankTab({ course }: { course: Course }) {
  const [creating, setCreating] = useState(false);
  const q = useQuery({ queryKey: ['pools', course.id], queryFn: () => bankApi.pools(course.id) });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const pools = q.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">Quizzes draw random questions from these pools. Import questions in Aiken format or write them here.</p>
        <Button onClick={() => setCreating(true)}>New pool</Button>
      </div>
      <Table head={['Pool', 'Questions', 'Description']}
        empty={pools.length ? undefined : <p className="p-6 text-center text-sm text-slate-500">No question pools yet.</p>}>
        {pools.map((p) => (
          <tr key={p.id}>
            <Td><Link to={`/courses/${course.id}/pools/${p.id}`} className="font-medium hover:underline">{p.name}</Link></Td>
            <Td className="tabular-nums">{p.questions_count ?? 0}</Td>
            <Td className="text-slate-600">{p.description}</Td>
          </tr>
        ))}
      </Table>
      <PoolDialog open={creating} onClose={() => setCreating(false)} courseId={course.id} />
    </div>
  );
}

export function PoolDialog({ open, onClose, courseId, pool }: {
  open: boolean; onClose: () => void; courseId: number; pool?: { id: number; name: string; description: string | null };
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const key = open ? String(pool?.id ?? 'new') : null;
  if (key !== openedFor) {
    setOpenedFor(key);
    setName(pool?.name ?? '');
    setDescription(pool?.description ?? '');
  }

  const save = useMutation({
    mutationFn: () => pool
      ? bankApi.updatePool(pool.id, { name: name.trim(), description: description.trim() || null })
      : bankApi.createPool(courseId, { name: name.trim(), description: description.trim() || null }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pools', courseId] });
      if (pool) qc.invalidateQueries({ queryKey: ['pool', pool.id] });
      onClose();
    },
  });
  const err = save.error instanceof ApiError ? (save.error.errors.name?.[0] ?? save.error.message) : null;

  return (
    <Modal open={open} onClose={onClose} title={pool ? 'Edit pool' : 'New question pool'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" form="pool-form" loading={save.isPending} disabled={!name.trim()}>Save</Button></>}>
      <form id="pool-form" className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save.mutate(); }}>
        {err && <Alert>{err}</Alert>}
        <Field label="Name">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder="e.g. Chapter 1: SQL basics" />}</Field>
        <Field label="Description (optional)">{(id) => <Textarea id={id} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />}</Field>
      </form>
    </Modal>
  );
}
