import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { coursesApi } from '@/api/courses';
import { useAuth } from '@/app/auth';
import { Card, EmptyState, PageHeader, PageLoader } from '@/components/ui';

export default function DashboardPage() {
  const { user } = useAuth();
  const courses = useQuery({ queryKey: ['courses', { archived: false }], queryFn: () => coursesApi.list() });

  return (
    <>
      <PageHeader title={`Welcome, ${user?.first_name}`} subtitle={user?.role === 'student' ? 'Your to-dos and subjects.' : 'Your classes at a glance.'} />
      <section aria-labelledby="my-courses" className="space-y-3">
        <h2 id="my-courses" className="text-lg font-semibold">My courses</h2>
        {courses.isLoading ? <PageLoader /> : courses.data?.data.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {courses.data.data.map((c) => (
              <Link key={c.id} to={`/courses/${c.id}`}>
                <Card className="p-4 hover:ring-brand-500">
                  <p className="text-sm font-semibold text-brand-700">{c.code}</p>
                  <p className="text-sm">{c.title}</p>
                </Card>
              </Link>
            ))}
          </div>
        ) : <EmptyState title="No courses yet" />}
      </section>
    </>
  );
}
