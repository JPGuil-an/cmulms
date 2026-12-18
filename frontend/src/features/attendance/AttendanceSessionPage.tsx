import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { attendanceApi, photoSrc } from '@/api/attendance';
import { ApiError } from '@/api/client';
import type { AttendanceRecord, AttendanceSession } from '@/api/types';
import { Countdown } from '@/components/Countdown';
import { toast } from '@/components/toast';
import { Alert, Button, Card, PageHeader, PageLoader } from '@/components/ui';
import { DASHBOARD_KEY } from '@/features/dashboard/StudentDashboard';
import { formatDateTime } from '@/lib/time';
import { AttendanceRoster } from './AttendanceRoster';
import { CodeDisplay } from './CodeDisplay';
import { CodeGate, type CaptureGrant } from './CodeGate';
import { LiveCapture } from './LiveCapture';
import { SessionForm } from './SessionForm';
import { AttendanceBadge, StateBadge } from './shared';

export default function AttendanceSessionPage() {
  const { courseId, sessionId } = useParams();
  const id = Number(sessionId);
  const q = useQuery({
    queryKey: ['attendance', 'session', id],
    queryFn: () => attendanceApi.get(id),
    refetchInterval: (query) => (query.state.data?.state === 'closed' ? false : 30_000),
  });

  if (q.isLoading) return <PageLoader />;
  if (q.error) {
    const status = q.error instanceof ApiError ? q.error.status : 0;
    return <Alert title={status === 403 ? 'No access' : status === 404 ? 'Not found' : 'Error'}>
      {status === 403 ? 'You are not enrolled in this course.' : q.error.message}
    </Alert>;
  }
  const s = q.data!;
  const back = <Link to={`/courses/${courseId}?tab=attendance`} className="text-sm text-brand-700 hover:underline">← Attendance</Link>;

  return (
    <>
      <div className="mb-2">{back}</div>
      <PageHeader title={s.title}
        subtitle={<span className="inline-flex flex-wrap items-center gap-2"><StateBadge state={s.state} />
          Opens {formatDateTime(s.opens_at)} · Closes {formatDateTime(s.closes_at)}
          {s.late_after && <> · Late after {formatDateTime(s.late_after)}</>}</span>} />
      {s.can.manage ? <TeacherView session={s} /> : <StudentView session={s} />}
    </>
  );
}

function TeacherView({ session: s }: { session: AttendanceSession }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const regen = useMutation({
    mutationFn: () => attendanceApi.regenerateCode(s.id),
    onSuccess: (fresh) => {
      qc.setQueryData(['attendance', 'session', s.id], fresh);
      toast.success('New code generated. The old code no longer works.');
    },
  });
  const remove = useMutation({
    mutationFn: () => attendanceApi.remove(s.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['attendance'] });
      qc.invalidateQueries({ queryKey: ['activities', s.course_id] });
      toast.success('Session deleted.');
      navigate(`/courses/${s.course_id}?tab=attendance`);
    },
    onError: (e) => toast.error(e instanceof ApiError ? (Object.values(e.errors)[0]?.[0] ?? e.message) : 'Could not delete.'),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setEditing(true)}>Edit session</Button>
        {!s.counts?.records && (
          <Button variant="ghost" loading={remove.isPending}
            onClick={() => window.confirm('Delete this attendance session?') && remove.mutate()}>Delete</Button>
        )}
      </div>
      {s.requires_code && s.state !== 'closed' && (
        <CodeDisplay session={s} regenerating={regen.isPending}
          onRegenerate={() => window.confirm('Make a new code? The current code will stop working.') && regen.mutate()} />
      )}
      {s.state === 'closed' && !s.finalized && (
        <Alert tone="info">Check-in has closed. Students who did not check in will be marked absent within a few minutes.</Alert>
      )}
      <AttendanceRoster session={s} />
      <SessionForm open={editing} onClose={() => setEditing(false)} courseId={s.course_id} session={s} />
    </div>
  );
}

function StudentView({ session: s }: { session: AttendanceSession }) {
  const qc = useQueryClient();
  const [grant, setGrant] = useState<CaptureGrant | null>(null);
  const [expiredNote, setExpiredNote] = useState(false);
  const record = s.my_record;

  const finish = (r: AttendanceRecord) => {
    setGrant(null);
    qc.setQueryData<AttendanceSession>(['attendance', 'session', s.id], (old) => (old ? { ...old, my_record: r } : old));
    qc.invalidateQueries({ queryKey: ['attendance', 'list', s.course_id] });
    qc.invalidateQueries({ queryKey: DASHBOARD_KEY });
    toast.success(r.status === 'late' ? 'Checked in, but after the late time.' : 'You are checked in.');
  };

  if (record) return <Done record={record} />;
  if (s.state === 'upcoming') {
    return <Card className="max-w-xl p-5"><p>Check-in has not opened yet. It opens {formatDateTime(s.opens_at)}.</p>
      <p className="mt-1 text-sm text-slate-600">This page updates by itself when check-in opens.</p></Card>;
  }
  if (s.state === 'closed') {
    return <Alert tone="warning" title="Check-in is closed">You did not check in for this session. If you were in class, talk to your teacher.</Alert>;
  }
  if (!s.can.check_in) return <Alert>Only enrolled students can check in.</Alert>;

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-700">Check-in closes {formatDateTime(s.closes_at)} · <Countdown dueAt={s.closes_at} className="font-medium" /></p>
      {!grant ? (
        <Card className="max-w-xl p-5">
          <h2 className="mb-1 text-lg font-semibold">Step 1 of 2: {s.requires_code ? 'Enter the code' : 'Start'}</h2>
          <p className="mb-4 text-sm text-slate-600">Next, you will take a live photo with your front camera.</p>
          {expiredNote && <div className="mb-4"><Alert tone="warning">Your check-in timed out. Please start again.</Alert></div>}
          <CodeGate session={s} onGranted={(g) => { setExpiredNote(false); setGrant(g); }} />
        </Card>
      ) : (
        <Card className="p-5">
          <h2 className="mb-3 text-lg font-semibold">Step 2 of 2: Take a live photo</h2>
          <LiveCapture session={s} grant={grant} onDone={finish} onExpired={() => { setGrant(null); setExpiredNote(true); }} />
        </Card>
      )}
    </div>
  );
}

function Done({ record }: { record: AttendanceRecord }) {
  return (
    <Card className="max-w-xl p-5">
      <div className="flex items-center gap-3">
        <AttendanceBadge status={record.status} />
        <p className="text-sm text-slate-700">
          {record.submitted_at ? <>Checked in {formatDateTime(record.submitted_at)} (server time)</> : 'Recorded by your teacher'}
        </p>
      </div>
      {record.override && <p className="mt-2 text-sm text-slate-600">Your teacher updated this record: {record.override.reason}</p>}
      {record.photo_url && <img src={photoSrc(record.photo_url)} alt="Your check-in photo" className="mt-4 max-h-64 rounded" />}
    </Card>
  );
}
