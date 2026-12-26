import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ApiError } from '@/api/client';
import { coursesApi } from '@/api/courses';
import { Alert, Badge, Button, PageHeader, PageLoader, cx } from '@/components/ui';
import { CourseActivities } from '@/features/activities/CourseActivities';
import { AssignmentsTab } from '@/features/assignments/AssignmentsTab';
import { AttendanceTab } from '@/features/attendance/AttendanceTab';
import { GradebookTab } from '@/features/grades/GradebookTab';
import { QuestionBankTab } from '@/features/questionBank/QuestionBankTab';
import { QuizzesTab } from '@/features/quizzes/QuizzesTab';
import { Stream } from '@/features/posts/Stream';
import { CourseFormDialog } from './CourseFormDialog';
import { CourseIndex } from './CourseIndex';
import { Roster } from './Roster';

export type Tab = 'stream' | 'activities' | 'assignments' | 'quizzes' | 'attendance' | 'grades' | 'bank' | 'roster';

export default function CourseHomePage() {
  const id = Number(useParams().courseId);
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState(false);
  // Moodle keeps the course index open on wide screens; on phones it starts closed.
  const [indexOpen, setIndexOpen] = useState(() => typeof window === 'undefined' || window.matchMedia?.('(min-width: 1024px)').matches !== false);
  const q = useQuery({ queryKey: ['course', id], queryFn: () => coursesApi.get(id) });

  if (q.isLoading) return <PageLoader />;
  if (q.error) {
    const status = q.error instanceof ApiError ? q.error.status : 0;
    return <Alert title={status === 403 ? 'No access' : status === 404 ? 'Not found' : 'Error'}>
      {status === 403 ? 'You are not enrolled in this course.' : q.error.message}
    </Alert>;
  }
  const c = q.data!;
  const tabs: { k: Tab; label: string }[] = [
    { k: 'stream', label: 'Stream' },
    { k: 'activities', label: 'Activities' },
    { k: 'assignments', label: 'Assignments' },
    { k: 'quizzes', label: 'Quizzes' },
    { k: 'attendance', label: 'Attendance' },
    { k: 'grades', label: c.can.manage ? 'Gradebook' : 'Grades' },
    ...(c.can.manage ? [{ k: 'bank' as const, label: 'Question bank' }, { k: 'roster' as const, label: 'Roster' }] : []),
  ];
  const requested = params.get('tab') as Tab | null;
  const tab: Tab = tabs.some((t) => t.k === requested) ? requested! : 'stream';
  const select = (k: Tab) => setParams(k === 'stream' ? {} : { tab: k }, { replace: true });

  return (
    <>
      <PageHeader
        crumbs={[{ label: 'My courses', to: '/courses' }, { label: c.code }]}
        title={c.title}
        subtitle={<>{c.code} · {c.teacher?.full_name}{c.term ? ` · ${c.term.name}` : ''} {c.is_archived && <Badge>Archived</Badge>}</>}
        actions={<>
          <Button variant="secondary" size="sm" onClick={() => setIndexOpen((o) => !o)} aria-expanded={indexOpen} aria-controls="course-index">
            {indexOpen ? 'Close course index' : 'Open course index'}
          </Button>
          {c.can.update && <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>Edit</Button>}
        </>}
      />
      <div className={cx('gap-6', indexOpen && 'lg:grid lg:grid-cols-[260px_minmax(0,1fr)]')}>
        {indexOpen && <CourseIndex course={c} onSelect={select} current={tab} />}
        <div className="min-w-0">
          <div role="tablist" aria-label="Course sections" className="mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
            {tabs.map((t) => (
              <button key={t.k} id={`tab-${t.k}`} role="tab" type="button" aria-selected={tab === t.k} aria-controls="course-panel" onClick={() => select(t.k)}
                className={cx('-mb-px whitespace-nowrap border-b-[3px] px-3 py-2.5 text-[0.95rem]', tab === t.k ? 'border-brand-600 font-semibold text-ink' : 'border-transparent text-ink hover:border-[#ced4da]')}>
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id="course-panel" aria-labelledby={`tab-${tab}`}>
            {tab === 'stream' && <Stream course={c} />}
            {tab === 'activities' && <CourseActivities course={c} />}
            {tab === 'assignments' && <AssignmentsTab course={c} />}
            {tab === 'quizzes' && <QuizzesTab course={c} />}
            {tab === 'grades' && <GradebookTab course={c} />}
            {tab === 'attendance' && <AttendanceTab course={c} />}
            {tab === 'bank' && c.can.manage && <QuestionBankTab course={c} />}
            {tab === 'roster' && c.can.manage && <Roster course={c} />}
          </div>
        </div>
      </div>
      {c.can.update && <CourseFormDialog open={editing} onClose={() => setEditing(false)} course={c} />}
    </>
  );
}
