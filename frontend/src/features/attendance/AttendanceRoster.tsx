import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { attendanceApi, photoSrc } from '@/api/attendance';
import { ApiError } from '@/api/client';
import type { AttendanceRosterRow, AttendanceSession, AttendanceStatus } from '@/api/types';
import { toast } from '@/components/toast';
import { Alert, Button, Field, Input, Modal, PageLoader, Select, Table, Td } from '@/components/ui';
import { formatDateTime } from '@/lib/time';
import { AttendanceBadge } from './shared';

export function AttendanceRoster({ session }: { session: AttendanceSession }) {
  const [editing, setEditing] = useState<AttendanceRosterRow | null>(null);
  const [viewing, setViewing] = useState<AttendanceRosterRow | null>(null);
  const q = useQuery({
    queryKey: ['attendance', 'roster', session.id],
    queryFn: () => attendanceApi.roster(session.id),
    refetchInterval: session.state === 'open' ? 10_000 : false,
  });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const { data: rows, summary } = q.data!;
  const pendingLabel = session.state === 'closed' ? 'absent' : 'pending';

  return (
    <section aria-labelledby="roster-h" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="roster-h" className="text-lg font-semibold">Roster</h2>
        <p className="text-sm text-slate-600" aria-live="polite">
          {summary.present} present · {summary.late} late · {summary.absent} absent · {summary.excused} excused
          {summary.pending > 0 && <> · {summary.pending} not checked in</>} · {summary.students} students
        </p>
      </div>
      <Table head={['Photo', 'Student', 'Status', 'Checked in (server time)', 'IP address', '']}
        empty={rows.length ? undefined : <p className="p-6 text-center text-sm text-slate-500">No students are enrolled.</p>}>
        {rows.map((row) => {
          const r = row.record;
          return (
            <tr key={row.student.id}>
              <Td>
                {r?.photo_url ? (
                  <button type="button" onClick={() => setViewing(row)} className="block rounded focus:outline-none focus:ring-2 focus:ring-brand-500"
                    aria-label={`View check-in photo of ${row.student.full_name}`}>
                    <img src={photoSrc(r.photo_url)} alt="" loading="lazy" className="h-12 w-16 rounded object-cover" />
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">{r?.photo_purged ? 'Deleted (retention)' : '—'}</span>
                )}
              </Td>
              <Td>
                <span className="font-medium">{row.student.full_name}</span><br />
                <span className="text-xs text-slate-500">{row.student.id_number}</span>
              </Td>
              <Td>
                <AttendanceBadge status={r?.status ?? pendingLabel} />
                {r?.override && (
                  <p className="mt-1 max-w-56 text-xs text-slate-500" title={r.override.reason}>
                    Changed by {r.override.by ?? 'staff'}: {r.override.reason}
                  </p>
                )}
              </Td>
              <Td className="tabular-nums">{r?.submitted_at ? formatDateTime(r.submitted_at) : '—'}</Td>
              <Td className="font-mono text-xs">{r?.ip ?? '—'}</Td>
              <Td><Button size="sm" variant="ghost" onClick={() => setEditing(row)}>Change</Button></Td>
            </tr>
          );
        })}
      </Table>
      <OverrideDialog session={session} row={editing} onClose={() => setEditing(null)} />
      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.student.full_name ?? ''} wide>
        {viewing?.record?.photo_url && (
          <figure>
            <img src={photoSrc(viewing.record.photo_url)} alt={`Check-in photo of ${viewing.student.full_name}`} className="w-full rounded" />
            <figcaption className="mt-2 text-sm text-slate-600">
              {viewing.record.submitted_at && <>Taken {formatDateTime(viewing.record.submitted_at)} (server time)</>}
              {viewing.record.user_agent && <span className="block truncate text-xs text-slate-500">{viewing.record.user_agent}</span>}
            </figcaption>
          </figure>
        )}
      </Modal>
    </section>
  );
}

const STATUSES: AttendanceStatus[] = ['present', 'late', 'absent', 'excused'];

function OverrideDialog({ session, row, onClose }: { session: AttendanceSession; row: AttendanceRosterRow | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<AttendanceStatus>('present');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [openedFor, setOpenedFor] = useState<number | null>(null);

  if (row && openedFor !== row.student.id) {
    setOpenedFor(row.student.id);
    setStatus(row.record?.status ?? 'present');
    setReason('');
    setError('');
  }
  if (!row && openedFor !== null) setOpenedFor(null);

  const save = useMutation({
    mutationFn: () => row!.record
      ? attendanceApi.override(row!.record.id, status, reason.trim())
      : attendanceApi.mark(session.id, row!.student.id, status, reason.trim()),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['attendance'] });
      toast.success('Attendance updated. The change is recorded in the audit log.');
      onClose();
    },
    onError: (e) => setError(e instanceof ApiError ? (Object.values(e.errors)[0]?.[0] ?? e.message) : 'Could not save.'),
  });

  return (
    <Modal open={!!row} onClose={onClose} title={row ? `Change status: ${row.student.full_name}` : ''}
      footer={<>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" form="override-form" loading={save.isPending}>Save</Button>
      </>}>
      <form id="override-form" noValidate className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        if (reason.trim().length < 3) return setError('Give a reason (at least 3 characters).');
        save.mutate();
      }}>
        {error && <Alert>{error}</Alert>}
        <Field label="Status">
          {(id, d) => <Select id={id} aria-describedby={d} value={status} onChange={(e) => setStatus(e.target.value as AttendanceStatus)}>
            {STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
          </Select>}
        </Field>
        <Field label="Reason" hint="Required. Saved with your name in the audit log.">
          {(id, d) => <Input id={id} aria-describedby={d} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. Camera not working; seen in class" />}
        </Field>
      </form>
    </Modal>
  );
}
