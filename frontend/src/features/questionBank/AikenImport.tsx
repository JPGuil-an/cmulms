import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { bankApi } from '@/api/quizzes';
import type { AikenPreview } from '@/api/types';
import { toast } from '@/components/toast';
import { Alert, Button, Field, Input, Modal, Textarea, cx } from '@/components/ui';

const EXAMPLE = `What does SQL stand for?
A. Structured Query Language
B. Simple Question Language
C. Standard Query Logic
ANSWER: A`;

/** Upload or paste → server preview with line-numbered errors → import (all or nothing). */
export function AikenImport({ open, onClose, poolId }: { open: boolean; onClose: () => void; poolId: number }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [points, setPoints] = useState(1);
  const [preview, setPreview] = useState<AikenPreview | null>(null);
  const source = () => file ?? text;

  const reset = () => { setFile(null); setText(''); setPreview(null); setPoints(1); if (fileRef.current) fileRef.current.value = ''; };
  const close = () => { reset(); onClose(); };

  const check = useMutation({ mutationFn: () => bankApi.aikenPreview(poolId, source()), onSuccess: setPreview });
  const save = useMutation({
    mutationFn: () => bankApi.aikenImport(poolId, source(), points),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['pool', poolId] });
      toast.success(`Imported ${r.imported} question${r.imported === 1 ? '' : 's'}.`);
      close();
    },
  });
  const err = (e: unknown) => (e instanceof ApiError ? (Object.values(e.errors)[0]?.[0] ?? e.message) : e ? 'Request failed.' : null);
  const lines = text.split(/\r\n|\r|\n/);

  return (
    <Modal open={open} onClose={close} wide title="Import questions (Aiken format)"
      footer={<>
        <Button variant="secondary" onClick={close}>Cancel</Button>
        {preview?.can_import
          ? <Button onClick={() => save.mutate()} loading={save.isPending}>Import {preview.questions.length} question{preview.questions.length === 1 ? '' : 's'}</Button>
          : <Button onClick={() => check.mutate()} loading={check.isPending} disabled={!file && !text.trim()}>Check file</Button>}
      </>}>
      <div className="space-y-4">
        {(err(check.error) || err(save.error)) && <Alert>{err(check.error) ?? err(save.error)}</Alert>}
        <details className="rounded-md bg-slate-50 p-3 text-sm">
          <summary className="cursor-pointer font-medium">Format</summary>
          <p className="mt-2 text-slate-600">One question per block, a blank line between questions, 2 to 10 options (A., B., …), and an ANSWER line with the correct letter.</p>
          <pre className="mt-2 overflow-x-auto rounded bg-white p-2 text-xs ring-1 ring-slate-200">{EXAMPLE}</pre>
        </details>
        <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <Field label="Upload a .txt file">
            {(id) => <input id={id} ref={fileRef} type="file" accept=".txt,text/plain" className="block w-full text-sm"
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); setText(''); setPreview(null); }} />}
          </Field>
          <Field label="Points each">{(id) => <Input id={id} type="number" min={0.5} max={100} step={0.5} value={points} onChange={(e) => setPoints(Number(e.target.value))} className="w-24" />}</Field>
        </div>
        {!file && (
          <Field label="…or paste the questions">
            {(id) => <Textarea id={id} rows={8} className="font-mono" value={text} placeholder={EXAMPLE}
              onChange={(e) => { setText(e.target.value); setPreview(null); }} />}
          </Field>
        )}

        {preview && (
          <section aria-live="polite" className="space-y-3">
            {preview.errors.length > 0 ? (
              <Alert title={`${preview.errors.length} problem${preview.errors.length === 1 ? '' : 's'} found. Nothing will be imported until they are fixed.`}>
                <ul className="mt-1 space-y-1">
                  {preview.errors.map((e, i) => (
                    <li key={i}>
                      <span className="font-mono font-semibold">Line {e.line}:</span> {e.message}
                      {!file && lines[e.line - 1] !== undefined && <code className="ml-2 rounded bg-red-100 px-1 text-xs">{lines[e.line - 1] || '(blank)'}</code>}
                    </li>
                  ))}
                </ul>
              </Alert>
            ) : (
              <Alert tone="success">All {preview.questions.length} questions are valid.</Alert>
            )}
            {preview.questions.length > 0 && (
              <ol className="max-h-72 space-y-3 overflow-y-auto rounded-md border p-3 text-sm">
                {preview.questions.map((q, i) => (
                  <li key={i}>
                    <p className="font-medium"><span className="mr-1 text-xs text-slate-500">line {q.line}</span>{q.body}</p>
                    <ul className="ml-4 mt-1">
                      {q.options.map((o, k) => (
                        <li key={k} className={cx(o.is_correct && 'font-medium text-green-800')}>
                          {String.fromCharCode(65 + k)}. {o.body}{o.is_correct && ' ✓'}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
      </div>
    </Modal>
  );
}
