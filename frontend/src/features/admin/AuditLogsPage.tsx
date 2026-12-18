import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { adminApi } from '@/api/admin';
import { Alert, Input, PageHeader, PageLoader, Table, Td } from '@/components/ui';
import { formatDateTime } from '@/lib/time';
import { Pager } from './UsersPage';

export default function AuditLogsPage() {
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const logs = useQuery({
    queryKey: ['audit', { action, page }],
    queryFn: () => adminApi.auditLogs({ action: action || undefined, page }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title="Audit log" subtitle="Security-relevant actions: logins, lockouts, password changes, imports, role changes, exports." />
      <Input className="mb-4 max-w-xs" placeholder="Filter by action (e.g. login.)" aria-label="Filter by action" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} />
      {logs.isLoading ? <PageLoader /> : logs.error ? <Alert>{logs.error.message}</Alert> : (
        <>
          <Table head={['When', 'Action', 'By', 'Subject', 'IP', 'Details']}>
            {logs.data!.data.map((l) => (
              <tr key={l.id}>
                <Td className="whitespace-nowrap text-xs">{formatDateTime(l.created_at)}</Td>
                <Td className="font-mono text-xs">{l.action}</Td>
                <Td className="text-xs">{l.user ? `${l.user.full_name} (${l.user.id_number})` : '—'}</Td>
                <Td className="text-xs">{l.subject_type ? `${l.subject_type} #${l.subject_id}` : '—'}</Td>
                <Td className="font-mono text-xs">{l.ip}</Td>
                <Td className="max-w-xs truncate font-mono text-xs text-slate-500" >{l.meta ? JSON.stringify(l.meta) : ''}</Td>
              </tr>
            ))}
          </Table>
          <Pager page={page} last={logs.data!.meta.last_page} total={logs.data!.meta.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
