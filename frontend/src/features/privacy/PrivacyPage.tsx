import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { privacyApi } from '@/api/privacy';
import type { MeResponse } from '@/api/types';
import { LogoMark } from '@/app/AppLayout';
import { ME_KEY, useAuth } from '@/app/auth';
import { Alert, Button, Card, PageLoader } from '@/components/ui';
import { formatDateTime } from '@/lib/time';

/** Public page; also the acknowledgement screen after first sign-in (the server blocks the API until then). */
export default function PrivacyPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [read, setRead] = useState(false);
  const notice = useQuery({ queryKey: ['privacy'], queryFn: privacyApi.notice, staleTime: 60 * 60_000 });
  const consents = useQuery({ queryKey: ['consents'], queryFn: privacyApi.consents, enabled: !!user && !user.privacy_ack_required });
  const ack = useMutation({
    mutationFn: () => privacyApi.acknowledge(notice.data!.version),
    onSuccess: (r) => {
      const cur = qc.getQueryData<MeResponse | null>(ME_KEY);
      if (cur) qc.setQueryData(ME_KEY, { ...cur, user: { ...cur.user, privacy_ack_required: false, privacy_ack_at: r.privacy_ack_at } });
      nav(from && from !== '/privacy' ? from : '/', { replace: true });
    },
    onError: () => notice.refetch(),
  });
  const mustAck = !!user?.privacy_ack_required;

  if (notice.isLoading) return <PageLoader />;
  if (notice.error) return <div className="mx-auto max-w-3xl p-6"><Alert>{notice.error.message}</Alert></div>;
  const n = notice.data!;

  return (
    <div className="min-h-screen bg-page">
      <div className="h-[60px] bg-white shadow-nav">
        <div className="mx-auto flex h-full max-w-3xl items-center gap-2 px-4 sm:px-8">
          <LogoMark />
          <span className="text-[1.05rem] font-bold tracking-tight">CMU CISC <span className="font-normal text-slate-600">LMS</span></span>
        </div>
      </div>
      <main id="main" className="mx-auto max-w-3xl space-y-5 p-4 sm:p-8">
        <header>
          <p className="text-sm text-slate-600">Central Mindanao University · CISC LMS</p>
          <h1 className="mt-1 text-[1.85rem] font-bold leading-tight">{n.title}</h1>
          <p className="mt-1 text-sm text-slate-600">Version {n.version} · Personal information controller: {n.controller}</p>
        </header>
        {mustAck && <Alert tone="info" title="Please read before continuing">You need to acknowledge this notice once (and again if it changes) before using the LMS.</Alert>}

        {n.sections.map((s) => (
          <Card key={s.heading} className="overflow-x-auto p-5">
            <h2 className="mb-3 text-[1.15rem] font-bold">{s.heading}</h2>
            <table className="min-w-full text-sm">
              <thead className="text-left text-xs text-slate-500"><tr><th scope="col" className="pb-2 pr-3 font-medium">Data</th><th scope="col" className="pb-2 pr-3 font-medium">Why</th><th scope="col" className="pb-2 font-medium">How long</th></tr></thead>
              <tbody className="divide-y align-top">
                {s.rows.map((r) => <tr key={r.data}><td className="py-2 pr-3">{r.data}</td><td className="py-2 pr-3">{r.purpose}</td><td className="py-2">{r.retention}</td></tr>)}
              </tbody>
            </table>
          </Card>
        ))}

        <Card className="space-y-2 p-5">
          <h2 className="text-[1.15rem] font-bold">Important to know</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">{n.statements.map((t) => <li key={t}>{t}</li>)}</ul>
        </Card>
        <Card className="space-y-2 p-5">
          <h2 className="text-[1.15rem] font-bold">Before each exam</h2>
          <p className="text-sm">Each quiz shows a short disclosure of what it records and asks you to accept it before you start. It lists:</p>
          <ul className="list-disc space-y-1 pl-5 text-sm">{n.exam_disclosure.items.map((i) => <li key={i.data}><span className="font-medium">{i.data}</span>: {i.purpose}</li>)}</ul>
        </Card>
        <Card className="space-y-2 p-5">
          <h2 className="text-[1.15rem] font-bold">Your rights</h2>
          {n.rights.map((t) => <p key={t} className="text-sm">{t}</p>)}
          <p className="text-sm"><span className="font-medium">Data Protection Officer:</span> {n.dpo_contact}</p>
        </Card>

        {mustAck ? (
          <Card className="space-y-3 p-5">
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={read} onChange={(e) => setRead(e.target.checked)} /> I have read and understood this privacy notice.</label>
            {ack.error && <Alert>{ack.error.message}</Alert>}
            <Button onClick={() => ack.mutate()} disabled={!read} loading={ack.isPending}>Continue</Button>
          </Card>
        ) : user ? (
          <Card className="space-y-2 p-5">
            <h2 className="text-[1.15rem] font-bold">Your acknowledgements</h2>
            {consents.data?.length ? (
              <ul className="space-y-1 text-sm">
                {consents.data.map((c, i) => <li key={i}>{c.document_type === 'privacy_notice' ? 'Privacy notice' : 'Exam disclosure'} v{c.version} · {formatDateTime(c.accepted_at)}</li>)}
              </ul>
            ) : <p className="text-sm text-slate-500">None recorded.</p>}
            <Link to="/" className="inline-block text-sm text-brand-600 hover:underline">← Back to the LMS</Link>
          </Card>
        ) : <Link to="/login" className="inline-block text-sm text-brand-600 hover:underline">← Log in</Link>}
      </main>
    </div>
  );
}
