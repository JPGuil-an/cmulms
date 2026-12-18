import { useQuery } from '@tanstack/react-query';
import { activitiesApi } from '@/api/activities';
import { useAuth } from '@/app/auth';
import { Alert, PageHeader, PageLoader } from '@/components/ui';
import { DASHBOARD_KEY, StudentDashboard } from './StudentDashboard';
import { TeacherDashboard } from './TeacherDashboard';

export default function DashboardPage() {
  const { user } = useAuth();
  // Refetch every 2 minutes so items move between groups and the clock offset stays fresh.
  const q = useQuery({ queryKey: DASHBOARD_KEY, queryFn: activitiesApi.dashboard, refetchInterval: 120_000 });

  return (
    <>
      <PageHeader title={`Welcome, ${user?.first_name}`} subtitle={user?.role === 'student' ? 'Your to-dos, by due date.' : 'Your classes at a glance.'} />
      {q.isLoading ? <PageLoader /> : q.error ? <Alert>{q.error.message}</Alert> : q.data?.role === 'student'
        ? <StudentDashboard data={q.data} />
        : q.data ? <TeacherDashboard data={q.data} /> : null}
    </>
  );
}
