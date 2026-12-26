import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { activitiesApi } from '@/api/activities';
import type { Activity, Course } from '@/api/types';
import { ActivityIcon } from '@/components/ActivityIcon';
import { cx } from '@/components/ui';
import type { Tab } from './CourseHomePage';

const SECTIONS: { type: string; title: string; tab: Tab }[] = [
  { type: 'assignment', title: 'Assignments', tab: 'assignments' },
  { type: 'quiz', title: 'Quizzes', tab: 'quizzes' },
  { type: 'reading', title: 'Readings', tab: 'stream' },
  { type: 'attendance', title: 'Attendance', tab: 'attendance' },
];

export function activityHref(courseId: number, a: Pick<Activity, 'ref'>): string | null {
  if (a.ref?.type === 'post') return `/courses/${courseId}#post-${a.ref.id}`;
  if (a.ref?.type === 'quiz') return `/courses/${courseId}/quizzes/${a.ref.id}`;
  if (a.ref?.type === 'assignment') return `/courses/${courseId}/assignments/${a.ref.id}`;
  if (a.ref?.type === 'attendancesession') return `/courses/${courseId}/attendance/${a.ref.id}`;
  return null;
}

/** Left-hand course index (like Moodle's course index drawer): activities by section, with completion ticks. */
export function CourseIndex({ course, onSelect, current }: { course: Course; onSelect: (t: Tab) => void; current: Tab }) {
  const q = useQuery({ queryKey: ['activities', course.id], queryFn: () => activitiesApi.forCourse(course.id) });
  const items = q.data ?? [];
  return (
    <aside id="course-index" aria-label="Course index" className="mb-6 self-start rounded-lg border border-line bg-white lg:sticky lg:top-[76px] lg:mb-0 lg:max-h-[calc(100vh-96px)] lg:overflow-y-auto">
      <p className="border-b border-line px-4 py-3 text-[1.05rem] font-bold">Course index</p>
      <ul className="py-1 text-[0.95rem]">
        <li>
          <button type="button" onClick={() => onSelect('stream')}
            className={cx('w-full px-4 py-2 text-left hover:bg-[#f1f3f5]', current === 'stream' && 'border-l-[3px] border-brand-600 bg-brand-50 pl-[13px] font-semibold')}>
            General
          </button>
        </li>
        {SECTIONS.map((s) => (
          <IndexSection key={s.type} title={s.title} active={current === s.tab && s.tab !== 'stream'} onTitle={() => onSelect(s.tab)}
            items={items.filter((a) => a.type === s.type)} course={course} loading={q.isLoading} />
        ))}
      </ul>
    </aside>
  );
}

function IndexSection({ title, items, course, onTitle, active, loading }: {
  title: string; items: Activity[]; course: Course; onTitle: () => void; active: boolean; loading: boolean;
}) {
  const [open, setOpen] = useState(true);
  return (
    <li className="border-t border-line first:border-t-0">
      <div className={cx('flex items-center', active && 'border-l-[3px] border-brand-600 bg-brand-50')}>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${title}`}
          className="ml-1 rounded p-2 text-slate-600 hover:bg-[#e9ecef]">
          <svg viewBox="0 0 12 12" className={cx('h-3 w-3 transition-transform', open ? 'rotate-90' : '')} aria-hidden="true"><path d="M4 2l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
        </button>
        <button type="button" onClick={onTitle} className={cx('flex-1 py-2 pr-4 text-left font-semibold hover:underline')}>{title}</button>
      </div>
      {open && (
        <ul className="pb-2">
          {loading ? <li className="px-10 py-1 text-sm text-slate-500">Loading…</li>
            : items.length === 0 ? <li className="px-10 py-1 text-sm text-slate-500">Nothing yet</li>
            : items.map((a) => {
              const href = activityHref(course.id, a);
              const done = a.my_status === 'done' || a.my_status === 'late';
              return (
                <li key={a.id} className="flex items-center gap-2 py-1 pl-9 pr-3 text-sm">
                  <ActivityIcon type={a.type} size="sm" className="!h-5 !w-5" />
                  {href ? <Link to={href} className="min-w-0 flex-1 truncate text-ink hover:text-brand-600 hover:underline" title={a.title}>{a.title}</Link>
                    : <span className="min-w-0 flex-1 truncate">{a.title}</span>}
                  {!course.can.manage && (
                    <span className={cx('h-4 w-4 shrink-0 rounded-full border', done ? 'border-[#357a32] bg-[#357a32]' : 'border-[#8f959e]')}
                      role="img" aria-label={done ? 'Done' : 'Not done'}>
                      {done && <svg viewBox="0 0 16 16" className="h-full w-full text-white" aria-hidden="true"><path d="M4 8.5l2.5 2.5L12 5.5" fill="none" stroke="currentColor" strokeWidth="2" /></svg>}
                    </span>
                  )}
                </li>
              );
            })}
        </ul>
      )}
    </li>
  );
}
