import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { bankApi } from '@/api/quizzes';
import type { Question } from '@/api/types';
import { toast } from '@/components/toast';
import { Alert, Badge, Button, Card, EmptyState, PageHeader, PageLoader } from '@/components/ui';
import { AikenImport } from './AikenImport';
import { PoolDialog } from './QuestionBankTab';
import { QuestionEditor } from './QuestionEditor';

export default function PoolPage() {
  const courseId = Number(useParams().courseId);
  const poolId = Number(useParams().poolId);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<Question | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const q = useQuery({ queryKey: ['pool', poolId], queryFn: () => bankApi.pool(poolId) });

  const refresh = () => { qc.invalidateQueries({ queryKey: ['pool', poolId] }); qc.invalidateQueries({ queryKey: ['pools', courseId] }); };
  const fail = (e: unknown) => toast.error(e instanceof ApiError ? (Object.values(e.errors)[0]?.[0] ?? e.message) : 'Request failed.');
  const dup = useMutation({ mutationFn: bankApi.duplicateQuestion, onSuccess: () => { refresh(); toast.success('Copy added at the end.'); }, onError: fail });
  const del = useMutation({ mutationFn: bankApi.removeQuestion, onSuccess: () => { refresh(); toast.success('Question deleted.'); }, onError: fail });
  const delPool = useMutation({
    mutationFn: () => bankApi.removePool(poolId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['pools', courseId] }); navigate(`/courses/${courseId}?tab=bank`); },
    onError: fail,
  });

  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const pool = q.data!;
  const questions = pool.questions ?? [];

  return (
    <>
      <div className="mb-2"><Link to={`/courses/${courseId}?tab=bank`} className="text-sm text-brand-700 hover:underline">← Question bank</Link></div>
      <PageHeader title={pool.name} subtitle={pool.description ?? `${questions.length} question${questions.length === 1 ? '' : 's'}`}
        actions={<div className="flex flex-wrap gap-2">
          <Button onClick={() => setEditing('new')}>Add question</Button>
          <Button variant="secondary" onClick={() => setImporting(true)}>Import Aiken file</Button>
          <Button variant="ghost" onClick={() => setRenaming(true)}>Rename</Button>
          <Button variant="ghost" loading={delPool.isPending} onClick={() => window.confirm('Delete this pool and its questions?') && delPool.mutate()}>Delete pool</Button>
        </div>} />

      {questions.length === 0 ? (
        <EmptyState title="No questions yet">Add questions one by one, or import a .txt file in Aiken format.</EmptyState>
      ) : (
        <ol className="space-y-3">
          {questions.map((question, i) => (
            <li key={question.id}>
              <Card className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="whitespace-pre-wrap font-medium"><span className="mr-2 text-slate-500">{i + 1}.</span>{question.body}</p>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge>{question.type === 'true_false' ? 'True/false' : 'Multiple choice'}</Badge>
                    <span className="text-xs text-slate-600">{Number(question.points)} pt</span>
                    {question.used && <Badge tone="amber">Used in attempts</Badge>}
                  </div>
                </div>
                <ul className="ml-6 mt-2 space-y-0.5 text-sm">
                  {question.options.map((o, k) => (
                    <li key={o.id} className={o.is_correct ? 'font-medium text-green-800' : 'text-slate-700'}>
                      {String.fromCharCode(65 + k)}. {o.body}{o.is_correct && <span className="sr-only"> (correct)</span>}{o.is_correct && ' ✓'}
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex gap-2">
                  {!question.used && <Button size="sm" variant="secondary" onClick={() => setEditing(question)}>Edit</Button>}
                  <Button size="sm" variant="ghost" onClick={() => dup.mutate(question.id)}>Duplicate</Button>
                  <Button size="sm" variant="ghost" onClick={() => window.confirm('Delete this question? Past attempts keep it.') && del.mutate(question.id)}>Delete</Button>
                </div>
              </Card>
            </li>
          ))}
        </ol>
      )}
      <QuestionEditor open={editing !== null} onClose={() => setEditing(null)} poolId={poolId} question={editing === 'new' || !editing ? undefined : editing} />
      <AikenImport open={importing} onClose={() => setImporting(false)} poolId={poolId} />
      <PoolDialog open={renaming} onClose={() => setRenaming(false)} courseId={courseId} pool={pool} />
    </>
  );
}
