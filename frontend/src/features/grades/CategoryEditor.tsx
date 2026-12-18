import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError } from '@/api/client';
import { gradesApi } from '@/api/assignments';
import type { GradeCategory } from '@/api/types';
import { toast } from '@/components/toast';
import { Alert, Button, Input, Modal } from '@/components/ui';

type Row = { id?: number; name: string; weight: string; includes_attendance: boolean };

export function CategoryEditor({ courseId, categories, open, onClose }: { courseId: number; categories: GradeCategory[]; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [rows, setRows] = useState<Row[]>(() => categories.map((c) => ({ id: c.id, name: c.name, weight: String(c.weight), includes_attendance: c.includes_attendance })));
  const total = rows.reduce((s, r) => s + (Number(r.weight) || 0), 0);
  const save = useMutation({
    mutationFn: () => gradesApi.saveCategories(courseId, rows.map((r) => ({ id: r.id, name: r.name.trim(), weight: Number(r.weight), includes_attendance: r.includes_attendance }))),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['gradebook', courseId] });
      qc.invalidateQueries({ queryKey: ['grade-categories', courseId] });
      toast.success('Grade categories saved.');
      onClose();
    },
  });
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : patch.includes_attendance ? { ...r, includes_attendance: false } : r)));
  const valid = (rows.length === 0 || Math.abs(total - 100) < 0.001) && rows.every((r) => r.name.trim());
  const errs = save.error instanceof ApiError ? Object.values(save.error.errors).flat() : [];

  return (
    <Modal open={open} onClose={onClose} title="Grade categories" wide
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => save.mutate()} disabled={!valid} loading={save.isPending}>Save</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">Weights must add up to 100%. Each assignment and quiz picks a category in its settings. With no categories, the course grade is total points earned out of total possible.</p>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-slate-500"><th className="pb-2 font-medium">Name</th><th className="pb-2 font-medium">Weight %</th><th className="pb-2 font-medium">Attendance</th><th /></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id ?? `new-${i}`}>
                <td className="py-1 pr-2"><Input aria-label={`Category ${i + 1} name`} value={r.name} onChange={(e) => set(i, { name: e.target.value })} /></td>
                <td className="w-28 py-1 pr-2"><Input aria-label={`Category ${i + 1} weight`} type="number" min={0} max={100} value={r.weight} onChange={(e) => set(i, { weight: e.target.value })} /></td>
                <td className="py-1 pr-2"><label className="flex items-center gap-2"><input type="checkbox" checked={r.includes_attendance} onChange={(e) => set(i, { includes_attendance: e.target.checked })} /> Attendance rate</label></td>
                <td className="py-1 text-right"><Button size="sm" variant="ghost" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label={`Remove ${r.name || 'category'}`}>Remove</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex items-center justify-between">
          <Button variant="secondary" size="sm" onClick={() => setRows((rs) => [...rs, { name: '', weight: '0', includes_attendance: false }])}>Add category</Button>
          <p className={Math.abs(total - 100) < 0.001 || !rows.length ? 'text-sm text-slate-600' : 'text-sm font-medium text-red-700'} aria-live="polite">Total: {total}%</p>
        </div>
        <p className="text-xs text-slate-500">"Attendance rate" adds the student's attendance (present and late count; excused sessions are left out) to that category as one item worth 100 points.</p>
        {errs.length ? <Alert>{errs.join(' ')}</Alert> : save.error && <Alert>{save.error.message}</Alert>}
      </div>
    </Modal>
  );
}
