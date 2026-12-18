import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { coursesApi } from '@/api/courses';
import { Alert, Badge, Button, Card, EmptyState, PageHeader, PageLoader, cx } from '@/components/ui';
import { CourseFormDialog } from './CourseFormDialog';
import { Roster } from './Roster';

export default function CourseHomePage() {
  const id = Number(useParams().courseId);
  const [tab, setTab] = useState<'stream' | 'roster'>('stream');
  const [editing, setEditing] = useState(false);
  const q = useQuery({ queryKey: ['course', id], queryFn: () => coursesApi.get(id) });

  if (q.isLoading) return <PageLoader />;
  if (q.error) {
    const status = q.error instanceof ApiError ? q.error.status : 0;
    return <Alert title={status === 403 ? 'No access' : status === 404 ? 'Not found' : 'Error'}>
      {status === 403 ? 'You are not enrolled in this course.' : q.error.message}
    </Alert>;
  }
  const c = q.data!;
  const tabs: { k: 'stream' | 'roster'; label: string }[] = [{ k: 'stream', label: 'Stream' }, ...(c.can.manage ? [{ k: 'roster' as const, label: 'Roster' }] : [])];

  return (
    <>
      <PageHeader
        title={`${c.code} · ${c.title}`}
        subtitle={<>{c.teacher?.full_name}{c.term ? ` · ${c.term.name}` : ''} {c.is_archived && <Badge>Archived</Badge>}</>}
        actions={c.can.update ? <Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button> : undefined}
      />
      <div role="tablist" aria-label="Course sections" className="mb-5 flex gap-1 border-b">
        {tabs.map((t) => (
          <button key={t.k} role="tab" type="button" aria-selected={tab === t.k} onClick={() => setTab(t.k)}
            className={cx('-mb-px border-b-2 px-4 py-2 text-sm font-medium', tab === t.k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-600 hover:text-slate-900')}>
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'stream' && (
          <Card className="p-5">
            {c.description && <p className="mb-4 whitespace-pre-line text-sm text-slate-700">{c.description}</p>}
            <EmptyState title="No posts yet">Announcements and materials will appear here.</EmptyState>
          </Card>
        )}
        {tab === 'roster' && c.can.manage && <Roster course={c} />}
      </div>
      {c.can.update && <CourseFormDialog open={editing} onClose={() => setEditing(false)} course={c} />}
    </>
  );
}
