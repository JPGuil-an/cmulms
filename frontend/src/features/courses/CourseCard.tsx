import { Link } from 'react-router-dom';
import { CourseImage } from '@/components/CourseImage';
import { Badge } from '@/components/ui';

/** Moodle-style course card: generated pattern header, category line, course name, details. */
export function CourseCard({ id, code, title, meta, archived }: { id: number; code: string; title: string; meta?: string; archived?: boolean }) {
  return (
    <Link to={`/courses/${id}`}
      className="group flex h-full flex-col overflow-hidden rounded-lg border border-line bg-white text-ink transition hover:text-ink hover:shadow-md focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-600/30">
      <CourseImage seed={id * 97 + code.length} className="h-28" />
      <div className="flex flex-1 flex-col p-4">
        <p className="flex items-center justify-between gap-2 text-sm text-slate-600">
          <span>{code}</span>
          {archived && <Badge>Archived</Badge>}
        </p>
        <p className="mt-1 font-semibold leading-snug text-brand-600 group-hover:underline">{title}</p>
        {meta && <p className="mt-auto pt-3 text-sm text-slate-600">{meta}</p>}
      </div>
    </Link>
  );
}
