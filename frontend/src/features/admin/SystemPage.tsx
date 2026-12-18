import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { adminApi } from '@/api/admin';
import { Alert, Badge, Card, PageHeader, PageLoader } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

const Row = ({ k, children }: { k: string; children: ReactNode }) => (
  <div className="flex justify-between gap-4 py-1.5 text-sm"><dt className="text-slate-600">{k}</dt><dd className="text-right font-medium">{children}</dd></div>
);

export default function SystemPage() {
  const q = useQuery({ queryKey: ['admin-system'], queryFn: adminApi.system });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const s = q.data!;
  return (
    <>
      <PageHeader title="System" subtitle="Effective settings (read-only). They are changed in the server's .env file and take effect after a config reload." />
      {(s.app.debug || !s.app.session_secure_cookie) && s.app.env === 'production' && (
        <Alert tone="warning" title="Production hardening">{s.app.debug && 'APP_DEBUG is on. '}{!s.app.session_secure_cookie && 'Session cookies are not marked Secure (set SESSION_SECURE_COOKIE=true behind HTTPS).'}</Alert>
      )}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Card className="p-5"><h2 className="mb-2 font-semibold">Application</h2><dl className="divide-y">
          <Row k="Environment">{s.app.env} {s.app.debug && <Badge tone="amber">debug</Badge>}</Row>
          <Row k="Timezone (display)">{s.app.timezone}</Row>
          <Row k="Queue / cache">{s.app.queue} / {s.app.cache}</Row>
          <Row k="Secure session cookie">{s.app.session_secure_cookie ? 'Yes' : 'No'}</Row>
          <Row k="Laravel / PHP">{s.versions.laravel} / {s.versions.php}</Row>
        </dl></Card>
        <Card className="p-5"><h2 className="mb-2 font-semibold">Security</h2><dl className="divide-y">
          <Row k="Failed sign-ins before lockout">{s.security.login_max_attempts}</Row>
          <Row k="Lockout">{s.security.lockout_minutes} min</Row>
          <Row k="API rate limit">{s.security.api_rate_per_minute} / min per user</Row>
          <Row k="Upload limits">{s.uploads.attachment_max_mb} MB posts · {s.uploads.submission_max_mb} MB submissions</Row>
        </dl></Card>
        <Card className="p-5"><h2 className="mb-2 font-semibold">Privacy and retention</h2><dl className="divide-y">
          <Row k="Privacy notice version">{s.versions.privacy_notice}</Row>
          <Row k="Exam disclosure version">{s.versions.exam_disclosure}</Row>
          <Row k="Attendance photos">{s.retention.attendance_photo_days} days after the session</Row>
          <Row k="Exam integrity data">{s.retention.exam_integrity_days} days after the term ends</Row>
          <Row k="Read notifications">{s.retention.notification_days} days</Row>
          <Row k="Last integrity purge">{s.retention.last_exam_integrity_purge ? formatDateTime(s.retention.last_exam_integrity_purge) : 'Nothing purged yet'}</Row>
          <Row k="DPO contact">{s.dpo_contact}</Row>
        </dl></Card>
        <Card className="p-5"><h2 className="mb-2 font-semibold">Activity</h2><dl className="divide-y">
          {Object.entries(s.counts.users).map(([r, n]) => <Row key={r} k={`${r[0].toUpperCase()}${r.slice(1)}s`}>{n}</Row>)}
          <Row k="Courses">{s.counts.courses}</Row>
          <Row k="Exam attempts in progress">{s.counts.attempts_in_progress}</Row>
          <Row k="Failed queue jobs">{s.counts.failed_jobs ? <Badge tone="red">{s.counts.failed_jobs}</Badge> : 0}</Row>
        </dl></Card>
      </div>
    </>
  );
}
