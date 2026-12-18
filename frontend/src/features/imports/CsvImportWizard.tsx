import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { coursesApi, lookupApi } from '@/api/courses';
import { importsApi } from '@/api/imports';
import type { ImportBatch } from '@/api/types';
import { Alert, Badge, Button, Card, Field, PageHeader, Select, Spinner, Table, Td, cx } from '@/components/ui';
import { toast } from '@/components/toast';

type Step = 'upload' | 'preview' | 'report';
const STEPS: { k: Step; label: string }[] = [{ k: 'upload', label: 'Upload' }, { k: 'preview', label: 'Review' }, { k: 'report', label: 'Report' }];

export default function CsvImportWizard() {
  const [params] = useSearchParams();
  const courseId = Number(params.get('course')) || undefined;
  const [step, setStep] = useState<Step>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [termId, setTermId] = useState('');
  const [autoCreate, setAutoCreate] = useState(false);
  const [batch, setBatch] = useState<ImportBatch | null>(null);

  const terms = useQuery({ queryKey: ['terms'], queryFn: lookupApi.terms });
  const course = useQuery({ queryKey: ['course', courseId], queryFn: () => coursesApi.get(courseId!), enabled: !!courseId });

  const preview = useMutation({
    mutationFn: () => importsApi.preview(file!, { term_id: termId ? Number(termId) : undefined, course_id: courseId, auto_create_sections: autoCreate }),
    onSuccess: (b) => { setBatch(b); setStep('preview'); },
  });
  const confirm = useMutation({
    mutationFn: () => importsApi.confirm(batch!.id),
    onSuccess: (b) => { setBatch(b); setStep('report'); },
  });

  // Poll the queued job until it finishes.
  const status = useQuery({
    queryKey: ['import', batch?.id],
    queryFn: () => importsApi.get(batch!.id),
    enabled: step === 'report' && !!batch,
    refetchInterval: (q) => (q.state.data && ['completed', 'failed'].includes(q.state.data.status) ? false : 1500),
  });
  const report = status.data ?? batch;

  const restart = () => { setStep('upload'); setFile(null); setBatch(null); preview.reset(); confirm.reset(); };

  return (
    <>
      <PageHeader title="Import students" subtitle={course.data ? `Into ${course.data.code} · ${course.data.title}` : 'Create or update student accounts from a CSV file.'} />
      <ol className="mb-6 flex gap-2 text-sm" aria-label="Import steps">
        {STEPS.map((s, i) => (
          <li key={s.k} aria-current={step === s.k ? 'step' : undefined}
            className={cx('flex items-center gap-2 rounded-full px-3 py-1', step === s.k ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600')}>
            <span className="font-semibold">{i + 1}</span> {s.label}
          </li>
        ))}
      </ol>

      {step === 'upload' && (
        <Card className="max-w-2xl space-y-5 p-6">
          <Alert tone="info" title="File format">
            CSV with a header row: <code className="font-mono">full_name,id_number,section_code</code>. Names may be written
            “Juan Dela Cruz” or “Dela Cruz, Juan” (quote names that contain commas). Existing students are matched on ID number and updated, never duplicated.
            New accounts get a default password and must change it on first login.
          </Alert>
          {preview.error && <Alert>{preview.error instanceof ApiError ? Object.values(preview.error.errors).flat()[0] ?? preview.error.message : preview.error.message}</Alert>}
          <Field label="CSV file">
            {(id) => <input id={id} type="file" accept=".csv,text/csv" onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:font-medium file:text-brand-700" />}
          </Field>
          <Field label="Term" hint="Section codes are looked up in this term.">
            {(id) => (
              <Select id={id} value={termId} onChange={(e) => setTermId(e.target.value)}>
                <option value="">Current term</option>
                {terms.data?.map((t) => <option key={t.id} value={t.id}>{t.name}{t.is_current ? ' (current)' : ''}</option>)}
              </Select>
            )}
          </Field>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={autoCreate} onChange={(e) => setAutoCreate(e.target.checked)} />
            <span>Create sections that do not exist yet <span className="text-slate-500">(otherwise rows with unknown section codes are rejected)</span></span>
          </label>
          <Button onClick={() => preview.mutate()} disabled={!file} loading={preview.isPending}>Validate and preview</Button>
        </Card>
      )}

      {step === 'preview' && batch?.preview && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-4">
            <Stat label="Rows in file" value={batch.total_rows} />
            <Stat label="New students" value={batch.preview.create_count} tone="green" />
            <Stat label="Updates" value={batch.preview.update_count} tone="sky" />
            <Stat label="Rejected rows" value={batch.error_rows} tone={batch.error_rows ? 'red' : undefined} />
          </div>
          {batch.preview.new_sections.length > 0 && <Alert tone="warning">These sections will be created: {batch.preview.new_sections.join(', ')}</Alert>}
          {batch.errors.length > 0 && <ErrorTable errors={batch.errors} />}
          <h2 className="font-semibold">Valid rows {batch.preview.valid_count > 100 && <span className="text-sm font-normal text-slate-500">(first 100 shown)</span>}</h2>
          <Table head={['Line', 'ID number', 'Last name', 'First name', 'Section', 'Action']}>
            {batch.preview.rows.map((r) => (
              <tr key={r.line}>
                <Td className="text-slate-500">{r.line}</Td><Td className="font-mono text-xs">{r.id_number}</Td>
                <Td>{r.last_name}</Td><Td>{r.first_name}</Td><Td>{r.section_code}</Td>
                <Td><Badge tone={r.action === 'create' ? 'green' : 'sky'}>{r.action}</Badge></Td>
              </tr>
            ))}
          </Table>
          {confirm.error && <Alert>{confirm.error.message}</Alert>}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={restart}>Start over</Button>
            <Button onClick={() => confirm.mutate()} loading={confirm.isPending} disabled={batch.preview.valid_count === 0}>
              Import {batch.preview.valid_count} student(s)
            </Button>
          </div>
        </div>
      )}

      {step === 'report' && report && (
        <Card className="max-w-2xl space-y-4 p-6">
          {report.status === 'completed' && report.result ? (
            <>
              <Alert tone="success" title="Import finished">
                {report.result.created} created, {report.result.updated} updated, {report.error_rows} rejected.
              </Alert>
              {report.result.has_credentials && (
                <Alert tone="warning" title="Download the default passwords now">
                  This file can be downloaded only once. Give each student their password privately; they must change it on first login.
                </Alert>
              )}
              <div className="flex flex-wrap gap-2">
                {report.result.has_credentials && (
                  <Button onClick={async () => {
                    try { await importsApi.downloadCredentials(report.id); setBatch({ ...report, result: { ...report.result!, has_credentials: false } }); status.refetch(); }
                    catch (e) { toast.error((e as Error).message); }
                  }}>Download default passwords</Button>
                )}
                {report.error_rows > 0 && <Button variant="secondary" onClick={() => importsApi.downloadErrors(report.id)}>Download error report</Button>}
                <Button variant="ghost" onClick={restart}>Import another file</Button>
                {courseId && <Link className="inline-flex items-center px-3 text-sm font-medium text-brand-700 hover:underline" to={`/courses/${courseId}`}>Back to course</Link>}
              </div>
              {report.errors.length > 0 && <ErrorTable errors={report.errors} />}
            </>
          ) : report.status === 'failed' ? (
            <Alert>{report.message ?? 'The import failed.'}</Alert>
          ) : (
            <div className="flex items-center gap-3 text-slate-700" role="status"><Spinner /> Importing… ({report.status})</div>
          )}
        </Card>
      )}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'green' | 'sky' | 'red' }) {
  const color = { green: 'text-green-700', sky: 'text-sky-700', red: 'text-red-700' };
  return (
    <Card className="p-4">
      <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
      <p className={cx('text-2xl font-semibold', tone && color[tone])}>{value}</p>
    </Card>
  );
}

function ErrorTable({ errors }: { errors: ImportBatch['errors'] }) {
  return (
    <div className="space-y-2">
      <h2 className="font-semibold text-red-700">Rejected rows</h2>
      <Table head={['Line', 'ID number', 'Problem', 'Row']}>
        {errors.map((e, i) => (
          <tr key={`${e.line}-${i}`}>
            <Td className="text-slate-500">{e.line}</Td><Td className="font-mono text-xs">{e.id_number || '—'}</Td>
            <Td className="text-red-700">{e.message}</Td><Td className="font-mono text-xs text-slate-500">{e.raw}</Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
