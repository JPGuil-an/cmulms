import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { coursesApi } from '@/api/courses';
import { hasRole, useAuth } from '@/app/auth';
import { Alert, Button, EmptyState, PageHeader, PageLoader } from '@/components/ui';
import { CourseCard } from './CourseCard';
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
        title="My courses"
        subtitle={user?.role === 'student' ? 'Subjects you are enrolled in.' : undefined}
        crumbs={[{ label: 'Dashboard', to: '/' }, { label: 'My courses' }]}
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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {q.data!.data.map((c) => (
            <CourseCard key={c.id} id={c.id} code={c.code} title={c.title} archived={c.is_archived}
              meta={[c.teacher?.full_name, c.term?.name, c.students_count !== undefined && user?.role !== 'student' ? `${c.students_count} students` : null].filter(Boolean).join(' · ')} />
          ))}
        </div>
      )}
      <CourseFormDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}
