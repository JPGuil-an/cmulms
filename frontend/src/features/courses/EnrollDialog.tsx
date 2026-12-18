import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { coursesApi, lookupApi } from '@/api/courses';
import type { Course } from '@/api/types';
import { Alert, Button, Field, Modal } from '@/components/ui';
import { toast } from '@/components/toast';

export function EnrollDialog({ course, open, onClose }: { course: Course; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<'section' | 'ids'>('section');
  const [sectionCodes, setSectionCodes] = useState<string[]>([]);
  const [ids, setIds] = useState('');
  const sections = useQuery({ queryKey: ['sections', course.term?.id], queryFn: () => lookupApi.sections(course.term?.id), enabled: open });

  const m = useMutation({
    mutationFn: () => coursesApi.enroll(course.id, mode === 'section'
      ? { section_codes: sectionCodes }
      : { id_numbers: ids.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean) }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['roster', course.id] });
      qc.invalidateQueries({ queryKey: ['course', course.id] });
      toast.success(`${r.enrolled} student(s) enrolled.`);
      if (r.not_found.length === 0) close();
    },
  });

  const close = () => { setSectionCodes([]); setIds(''); m.reset(); onClose(); };
  const disabled = mode === 'section' ? sectionCodes.length === 0 : ids.trim() === '';

  return (
    <Modal open={open} onClose={close} title="Enroll students"
      footer={<><Button variant="secondary" onClick={close}>Close</Button><Button onClick={() => m.mutate()} loading={m.isPending} disabled={disabled}>Enroll</Button></>}>
      <div className="space-y-4">
        <div role="radiogroup" aria-label="Enroll by" className="inline-flex rounded-md ring-1 ring-slate-300">
          {(['section', 'ids'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => setMode(k)}
              className={`px-3 py-1.5 text-sm ${mode === k ? 'bg-brand-600 text-white' : 'text-slate-700'} first:rounded-l-md last:rounded-r-md`}>
              {k === 'section' ? 'By section' : 'By ID number'}
            </button>
          ))}
        </div>
        {m.error && <Alert>{m.error.message}</Alert>}
        {m.data && m.data.not_found.length > 0 && (
          <Alert tone="warning" title="Some entries were not found">{m.data.not_found.join(', ')}</Alert>
        )}
        {mode === 'section' ? (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700">Sections ({course.term?.name ?? 'current term'})</legend>
            {sections.data?.length === 0 && <p className="text-sm text-slate-500">No sections in this term.</p>}
            <div className="grid grid-cols-2 gap-2">
              {sections.data?.map((s) => (
                <label key={s.id} className="flex items-center gap-2 rounded-md p-2 text-sm ring-1 ring-slate-200">
                  <input type="checkbox" checked={sectionCodes.includes(s.code)}
                    onChange={(e) => setSectionCodes((cur) => e.target.checked ? [...cur, s.code] : cur.filter((c) => c !== s.code))} />
                  <span className="font-medium">{s.code}</span>
                  <span className="text-slate-500">{s.students_count ?? 0}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : (
          <Field label="ID numbers" hint="One per line, or separated by commas.">
            {(id, d) => <textarea id={id} aria-describedby={d} rows={6} value={ids} onChange={(e) => setIds(e.target.value)}
              className="block w-full rounded-md border-0 px-3 py-2 font-mono text-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-600" />}
          </Field>
        )}
      </div>
    </Modal>
  );
}
