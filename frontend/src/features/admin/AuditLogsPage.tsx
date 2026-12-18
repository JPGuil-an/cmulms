import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { adminApi } from '@/api/admin';
import { Alert, Input, PageHeader, PageLoader, Table, Td } from '@/components/ui';
import { formatDateTime } from '@/lib/time';
import { Pager } from './UsersPage';

export default function AuditLogsPage() {
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const logs = useQuery({
    queryKey: ['audit', { action, from, to, page }],
    queryFn: () => adminApi.auditLogs({ action: action || undefined, from: from || undefined, to: to || undefined, page }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title="Audit log" subtitle="Security-relevant actions: logins, lockouts, password changes, imports, grade changes, exports, privacy acknowledgements, retention runs." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Input className="max-w-xs" placeholder="Filter by action (e.g. grade.)" aria-label="Filter by action" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} />
        <label className="text-sm text-slate-600">From <Input type="date" className="mt-1" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></label>
        <label className="text-sm text-slate-600">To <Input type="date" className="mt-1" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></label>
      </div>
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
                <Td className="max-w-sm font-mono text-xs text-slate-500">
                  {l.meta && (open === l.id
                    ? <><pre className="whitespace-pre-wrap break-all">{JSON.stringify(l.meta, null, 2)}</pre><button type="button" className="text-brand-700 hover:underline" onClick={() => setOpen(null)}>Hide</button></>
                    : <button type="button" className="block max-w-xs truncate text-left hover:underline" onClick={() => setOpen(l.id)} aria-label={`Show details for ${l.action}`}>{JSON.stringify(l.meta)}</button>)}
                </Td>
              </tr>
            ))}
          </Table>
          <Pager page={page} last={logs.data!.meta.last_page} total={logs.data!.meta.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
