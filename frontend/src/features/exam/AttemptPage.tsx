import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { attemptApi } from '@/api/quizzes';
import { Alert, PageLoader } from '@/components/ui';
import { AttemptResult, StaffAttemptView } from './AttemptResult';
import { ExamView } from './ExamView';

/** One route for an attempt: the exam while in progress, the result after, or the teacher's view. */
export default function AttemptPage() {
  const id = Number(useParams().attemptId);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['attempt', id], queryFn: () => attemptApi.get(id), refetchOnWindowFocus: false, staleTime: Infinity });

  if (q.isLoading) return <PageLoader />;
  if (q.error) {
    const status = q.error instanceof ApiError ? q.error.status : 0;
    return <Alert title={status === 403 ? 'No access' : 'Error'}>{status === 403 ? 'This attempt is not yours.' : q.error.message}</Alert>;
  }
  const a = q.data!;
  if (a.student) return <StaffAttemptView attempt={a} />;
  if (a.status === 'in_progress') {
    return <ExamView key={a.id} attempt={a} onFinished={() => {
      qc.invalidateQueries({ queryKey: ['quiz', a.quiz.id] });
      qc.invalidateQueries({ queryKey: ['quizzes', a.quiz.course_id] });
      qc.invalidateQueries({ queryKey: ['me', 'dashboard'] });
      if (qc.getQueryData<{ status: string }>(['attempt', id])?.status === 'in_progress') void q.refetch();
    }} />;
  }
  return <AttemptResult attempt={a} />;
}
