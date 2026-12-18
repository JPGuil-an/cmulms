import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { gradesApi } from '@/api/assignments';
import type { Course } from '@/api/types';
import { toast } from '@/components/toast';
import { Alert, Button, PageLoader } from '@/components/ui';
import { cx } from '@/components/ui';
import { CategoryEditor } from './CategoryEditor';
import { CourseGradeCard } from './MyGradesPage';
import { categoryPercent, cellText, cellTitle, pct } from './shared';

export function GradebookTab({ course }: { course: Course }) {
  return course.can.manage ? <TeacherGradebook course={course} /> : <StudentCourseGrades courseId={course.id} />;
}

function StudentCourseGrades({ courseId }: { courseId: number }) {
  const q = useQuery({ queryKey: ['my-grades'], queryFn: gradesApi.mine });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const g = q.data?.find((c) => c.course.id === courseId);
  return g ? <CourseGradeCard g={g} /> : <Alert tone="info">No grades for this course yet.</Alert>;
}

function TeacherGradebook({ course }: { course: Course }) {
  const [editing, setEditing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const q = useQuery({ queryKey: ['gradebook', course.id], queryFn: () => gradesApi.gradebook(course.id) });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const { categories, items, rows } = q.data!;
  const uncategorized = categories.length > 0 ? items.filter((i) => i.category_id === null) : [];
  const catName = (id: number | null) => categories.find((c) => c.id === id)?.name;

  const exportCsv = async () => {
    setExporting(true);
    try { await gradesApi.exportCsv(course.id); } catch (e) { toast.error((e as Error).message); } finally { setExporting(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          {categories.length
            ? categories.map((c) => `${c.name} ${c.weight}%`).join(' · ')
            : 'No categories: the course grade is total points earned out of total possible.'}
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setEditing(true)}>Categories</Button>
          <Button variant="secondary" onClick={exportCsv} loading={exporting}>Export CSV</Button>
        </div>
      </div>
      {uncategorized.length > 0 && (
        <Alert tone="warning">Not counted in the course grade until you give them a category: {uncategorized.map((i) => i.title).join(', ')}.</Alert>
      )}
      <p className="text-xs text-slate-500">Missing work counts as 0 only after its due time. Work that is submitted but not graded, and items not yet due, are left out.</p>
      {rows.length === 0 ? <Alert tone="info">No students enrolled.</Alert> : (
        <div className="overflow-x-auto rounded-lg bg-white shadow-sm ring-1 ring-slate-200">
          <table className="min-w-full text-sm">
            <caption className="sr-only">Gradebook for {course.code}</caption>
            <thead className="bg-slate-50 text-left text-xs text-slate-600">
              <tr>
                <th scope="col" className="sticky left-0 z-10 bg-slate-50 px-3 py-2 font-medium">Student</th>
                {items.map((i) => (
                  <th key={i.key} scope="col" className="min-w-24 px-3 py-2 font-medium">
                    <Link to={`/courses/${course.id}/${i.type === 'quiz' ? 'quizzes' : 'assignments'}/${i.id}`} className="hover:underline">{i.title}</Link>
                    <div className="font-normal text-slate-500">/{i.max_points}{catName(i.category_id) ? ` · ${catName(i.category_id)}` : ''}</div>
                  </th>
                ))}
                {categories.map((c) => <th key={c.id} scope="col" className="px-3 py-2 font-medium">{c.name}<div className="font-normal text-slate-500">{c.weight}%</div></th>)}
                <th scope="col" className="px-3 py-2 font-medium">Course</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.student.id}>
                  <th scope="row" className="sticky left-0 bg-white px-3 py-2 text-left font-medium">
                    {r.student.full_name}<div className="text-xs font-normal text-slate-500">{r.student.id_number}</div>
                  </th>
                  {items.map((i) => {
                    const c = r.cells[i.key];
                    return (
                      <td key={i.key} title={cellTitle(c, i)} className={cx('px-3 py-2 tabular-nums',
                        c.status === 'missing' && 'bg-red-50 text-red-700', c.status === 'submitted' && 'text-sky-700', c.status === 'not_submitted' && 'text-slate-400')}>
                        {cellText(c)}{c.is_late && c.status === 'graded' && <span className="ml-1 text-xs text-amber-700">late</span>}
                      </td>
                    );
                  })}
                  {categories.map((c) => <td key={c.id} className="px-3 py-2 tabular-nums">{pct(categoryPercent(r, c))}</td>)}
                  <td className="px-3 py-2 font-semibold tabular-nums">{pct(r.percent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && <CategoryEditor courseId={course.id} categories={categories} open onClose={() => setEditing(false)} />}
    </div>
  );
}
