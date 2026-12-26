import { useQuery } from '@tanstack/react-query';
import { activitiesApi } from '@/api/activities';
import { coursesApi } from '@/api/courses';
import { useAuth } from '@/app/auth';
import { Alert, Block, PageHeader, PageLoader } from '@/components/ui';
import { CourseCard } from '@/features/courses/CourseCard';
import { DASHBOARD_KEY, StudentDashboard } from './StudentDashboard';
import { TeacherDashboard } from './TeacherDashboard';

export default function DashboardPage() {
  const { user } = useAuth();
  const student = user?.role === 'student';
  // Refetch every 2 minutes so items move between groups and the clock offset stays fresh.
  const q = useQuery({ queryKey: DASHBOARD_KEY, queryFn: activitiesApi.dashboard, refetchInterval: 120_000 });
  const courses = useQuery({ queryKey: ['courses', { archived: false }], queryFn: () => coursesApi.list({}), enabled: student });

  return (
    <>
      <PageHeader title={`Hi, ${user?.first_name}!`} subtitle={student ? 'Your courses and what is due next.' : 'Your classes at a glance.'} />
      {q.isLoading ? <PageLoader /> : q.error ? <Alert>{q.error.message}</Alert> : q.data?.role === 'student' ? (
        <div className="space-y-6">
          {courses.data && courses.data.data.length > 0 && (
            <Block title="My courses">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {courses.data.data.slice(0, 8).map((c) => (
                  <CourseCard key={c.id} id={c.id} code={c.code} title={c.title} meta={c.teacher?.full_name} />
                ))}
              </div>
            </Block>
          )}
          <StudentDashboard data={q.data} />
        </div>
      ) : q.data ? <TeacherDashboard data={q.data} /> : null}
    </>
  );
}
