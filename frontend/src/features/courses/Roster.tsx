import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { coursesApi } from '@/api/courses';
import type { Course } from '@/api/types';
import { Alert, Badge, Button, EmptyState, Input, PageLoader, Table, Td } from '@/components/ui';
import { toast } from '@/components/toast';
import { useServerClock } from '@/hooks/useServerClock';
import { formatDateTime, relativeTime } from '@/lib/time';
import { EnrollDialog } from './EnrollDialog';

export function Roster({ course }: { course: Course }) {
  const qc = useQueryClient();
  const now = useServerClock(30_000);
  const [q, setQ] = useState('');
  const [section, setSection] = useState('');
  const [enrolling, setEnrolling] = useState(false);
  const roster = useQuery({ queryKey: ['roster', course.id, { section }], queryFn: () => coursesApi.roster(course.id, { section: section || undefined }) });

  const drop = useMutation({
    mutationFn: (userId: number) => coursesApi.drop(course.id, userId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['roster', course.id] }); toast.success('Student dropped.'); },
    onError: (e) => toast.error(e.message),
  });

  const needle = q.trim().toLowerCase();
  const rows = (roster.data?.data ?? []).filter((r) => !needle || r.user.full_name.toLowerCase().includes(needle) || r.user.id_number.toLowerCase().includes(needle));
  const sections = Array.from(new Set((roster.data?.data ?? []).map((r) => r.section).filter(Boolean))) as string[];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="max-w-xs" placeholder="Search name or ID" aria-label="Search roster" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Filter by section" className="rounded-md px-3 py-2 text-sm ring-1 ring-slate-300" value={section} onChange={(e) => setSection(e.target.value)}>
          <option value="">All sections</option>
          {(course.sections?.map((s) => s.code) ?? sections).map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <div className="ml-auto flex gap-2">
          <Link to={`/imports/students?course=${course.id}`} className="inline-flex items-center rounded-md px-4 py-2 text-sm font-medium ring-1 ring-slate-300 hover:bg-slate-50">Import CSV</Link>
          <Button onClick={() => setEnrolling(true)}>Enroll students</Button>
        </div>
      </div>
      {roster.isLoading ? <PageLoader /> : roster.error ? <Alert>{roster.error.message}</Alert> : (
        <>
          <p className="text-sm text-slate-600">{rows.length} student(s)</p>
          <Table head={['Student', 'ID number', 'Section', 'Last login', 'Last activity', '']}
            empty={rows.length === 0 ? <div className="p-6"><EmptyState title="No students enrolled" /></div> : undefined}>
            {rows.map((r) => (
              <tr key={r.enrollment_id}>
                <Td><span className="font-medium">{r.user.last_name}, {r.user.first_name}</span>{r.user.must_change_password && <> <Badge tone="amber">default password</Badge></>}</Td>
                <Td className="font-mono text-xs">{r.user.id_number}</Td>
                <Td>{r.section ?? '—'}</Td>
                <Td><span title={formatDateTime(r.user.last_login_at)}>{relativeTime(r.user.last_login_at, now)}</span></Td>
                <Td><span title={formatDateTime(r.user.last_activity_at)}>{relativeTime(r.user.last_activity_at, now)}</span></Td>
                <Td className="text-right">
                  <Button size="sm" variant="ghost" onClick={() => confirm(`Drop ${r.user.full_name} from ${course.code}?`) && drop.mutate(r.user.id)}>Drop</Button>
                </Td>
              </tr>
            ))}
          </Table>
        </>
      )}
      <EnrollDialog course={course} open={enrolling} onClose={() => setEnrolling(false)} />
    </div>
  );
}
