import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { coursesApi } from '@/api/courses';
import { hasRole, useAuth } from '@/app/auth';
import { Alert, Badge, Button, Card, EmptyState, PageHeader, PageLoader } from '@/components/ui';
import { CourseFormDialog } from './CourseFormDialog';

export default function CourseListPage() {
  const { user } = useAuth();
  const [archived, setArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const q = useQuery({ queryKey: ['courses', { archived }], queryFn: () => coursesApi.list({ include_archived: archived }) });
  const canCreate = hasRole(user, 'admin', 'teacher');

  return (
    <>
      <PageHeader
        title="Courses"
        subtitle={user?.role === 'student' ? 'Subjects you are enrolled in.' : undefined}
        actions={<>
          {canCreate && (
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Show archived
            </label>
          )}
          {canCreate && <Button onClick={() => setCreating(true)}>New course</Button>}
        </>}
      />
      {q.isLoading ? <PageLoader /> : q.error ? <Alert>{q.error.message}</Alert> : q.data!.data.length === 0 ? (
        <EmptyState title="No courses yet">{canCreate ? 'Create a course to get started.' : 'You are not enrolled in any course yet.'}</EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {q.data!.data.map((c) => (
            <Link key={c.id} to={`/courses/${c.id}`} className="group focus:outline-none">
              <Card className="h-full p-5 transition group-hover:ring-brand-500 group-focus-visible:ring-2 group-focus-visible:ring-brand-500">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-brand-700">{c.code}</p>
                  {c.is_archived && <Badge>Archived</Badge>}
                </div>
                <p className="mt-1 font-medium text-slate-900">{c.title}</p>
                <p className="mt-3 text-xs text-slate-500">
                  {c.teacher?.full_name}{c.term ? ` · ${c.term.name}` : ''}
                  {c.students_count !== undefined && user?.role !== 'student' ? ` · ${c.students_count} students` : ''}
                </p>
              </Card>
            </Link>
          ))}
        </div>
      )}
      <CourseFormDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}
