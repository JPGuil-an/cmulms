import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { gradesApi, type CourseGrades } from '@/api/assignments';
import { Alert, Card, EmptyState, PageHeader, PageLoader } from '@/components/ui';
import { formatDateTime } from '@/lib/time';
import { categoryPercent, cellText, pct } from './shared';

export default function MyGradesPage() {
  const q = useQuery({ queryKey: ['my-grades'], queryFn: gradesApi.mine });
  return (
    <>
      <PageHeader title="My grades" subtitle="Computed by the server from your graded work. Scores your teacher has not released yet are not shown or counted." />
      {q.isLoading ? <PageLoader /> : q.error ? <Alert>{q.error.message}</Alert> : !q.data?.length
        ? <EmptyState title="No courses yet" />
        : <div className="space-y-6">{q.data.map((g) => <CourseGradeCard key={g.course.id} g={g} link />)}</div>}
    </>
  );
}

export function CourseGradeCard({ g, link }: { g: CourseGrades; link?: boolean }) {
  const cats = g.category_list;
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">
          {link ? <Link to={`/courses/${g.course.id}?tab=grades`} className="hover:underline">{g.course.code} · {g.course.title}</Link> : `${g.course.code} · ${g.course.title}`}
        </h2>
        <p className="text-sm">Current grade: <span className="text-lg font-bold tabular-nums">{pct(g.percent)}</span></p>
      </div>
      {cats.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2 text-sm">
          {cats.map((c) => (
            <li key={c.id} className="rounded-md bg-slate-50 px-3 py-1.5 ring-1 ring-slate-200">
              {c.name} ({c.weight}%): <span className="font-medium tabular-nums">{pct(categoryPercent(g, c))}</span>
              {c.includes_attendance && g.attendance && <span className="text-slate-500"> · attended {g.attendance.attended} of {g.attendance.sessions}</span>}
            </li>
          ))}
        </ul>
      )}
      {g.items.length === 0 ? <p className="mt-3 text-sm text-slate-500">No graded items yet.</p> : (
        <table className="mt-4 w-full text-sm">
          <caption className="sr-only">Grades for {g.course.code}</caption>
          <thead className="text-left text-xs text-slate-500"><tr><th scope="col" className="py-1 font-medium">Item</th><th scope="col" className="py-1 font-medium">Due</th><th scope="col" className="py-1 text-right font-medium">Score</th></tr></thead>
          <tbody className="divide-y">
            {g.items.map((i) => {
              const c = g.cells[i.key];
              return (
                <tr key={i.key}>
                  <td className="py-2"><Link to={`/courses/${g.course.id}/${i.type === 'quiz' ? 'quizzes' : 'assignments'}/${i.id}`} className="hover:underline">{i.title}</Link>
                    <span className="ml-2 text-xs capitalize text-slate-500">{i.type}</span></td>
                  <td className="py-2 text-xs text-slate-600">{i.due_at ? formatDateTime(i.due_at) : '—'}</td>
                  <td className={`py-2 text-right tabular-nums ${c.status === 'missing' ? 'font-medium text-red-700' : ''}`}>
                    {c.status === 'graded' || c.status === 'missing' ? `${cellText(c)} / ${c.max}` : cellText(c)}
                    {c.status === 'missing' && <span className="ml-1 text-xs">missing</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
  );
}
