import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { adminApi } from '@/api/admin';
import type { Term } from '@/api/types';
import { Alert, Badge, Button, Card, Field, Input, PageHeader, PageLoader, Select, Table, Td } from '@/components/ui';
import { toast } from '@/components/toast';
import { formatDate } from '@/lib/time';

export default function TermsPage() {
  const qc = useQueryClient();
  const terms = useQuery({ queryKey: ['admin-terms'], queryFn: adminApi.terms });
  const [selected, setSelected] = useState<number | null>(null);
  const termId = selected ?? terms.data?.find((t) => t.is_current)?.id ?? terms.data?.[0]?.id;
  const sections = useQuery({ queryKey: ['admin-sections', termId], queryFn: () => adminApi.sections(termId), enabled: !!termId });

  const saveTerm = useMutation({
    mutationFn: ({ body, id }: { body: Partial<Term>; id?: number }) => adminApi.saveTerm(body, id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-terms'] }); qc.invalidateQueries({ queryKey: ['terms'] }); toast.success('Term saved.'); },
    onError: (e) => toast.error(e.message),
  });
  const addSection = useMutation({
    mutationFn: (code: string) => adminApi.saveSection({ term_id: termId, code }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-sections'] }); toast.success('Section added.'); },
    onError: (e) => toast.error(e.message),
  });
  const delSection = useMutation({
    mutationFn: adminApi.deleteSection,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-sections'] }),
  });

  const onAddTerm = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const sy = String(f.get('school_year'));
    const sem = String(f.get('semester')) as Term['semester'];
    saveTerm.mutate({ body: {
      name: `${sem === 'summer' ? 'Summer' : `${sem} Semester`} ${sy}`, school_year: sy, semester: sem,
      starts_on: (f.get('starts_on') as string) || null, ends_on: (f.get('ends_on') as string) || null, is_current: f.get('is_current') === 'on',
    } });
    e.currentTarget.reset();
  };
  const onAddSection = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get('code')).trim().toUpperCase();
    if (code) addSection.mutate(code);
    e.currentTarget.reset();
  };

  if (terms.isLoading) return <PageLoader />;
  return (
    <>
      <PageHeader title="Terms & sections" />
      {terms.error && <Alert>{terms.error.message}</Alert>}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4">
          <h2 className="font-semibold">Terms</h2>
          <Table head={['Term', 'Dates', '']}>
            {terms.data?.map((t) => (
              <tr key={t.id} className={t.id === termId ? 'bg-brand-50' : ''}>
                <Td><button type="button" className="font-medium hover:underline" onClick={() => setSelected(t.id)}>{t.name}</button> {t.is_current && <Badge tone="green">current</Badge>}</Td>
                <Td className="text-xs">{formatDate(t.starts_on)} – {formatDate(t.ends_on)}</Td>
                <Td className="text-right">{!t.is_current && <Button size="sm" variant="ghost" onClick={() => saveTerm.mutate({ id: t.id, body: { is_current: true } })}>Make current</Button>}</Td>
              </tr>
            ))}
          </Table>
          <Card className="p-4">
            <form onSubmit={onAddTerm} className="grid gap-3 sm:grid-cols-2">
              <Field label="School year">{(id) => <Input id={id} name="school_year" placeholder="2026-2027" pattern="\d{4}-\d{4}" required />}</Field>
              <Field label="Semester">{(id) => <Select id={id} name="semester"><option value="1st">1st</option><option value="2nd">2nd</option><option value="summer">Summer</option></Select>}</Field>
              <Field label="Starts">{(id) => <Input id={id} name="starts_on" type="date" />}</Field>
              <Field label="Ends">{(id) => <Input id={id} name="ends_on" type="date" />}</Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_current" /> Current term</label>
              <Button type="submit" loading={saveTerm.isPending}>Add term</Button>
            </form>
          </Card>
        </section>
        <section className="space-y-4">
          <h2 className="font-semibold">Sections in {terms.data?.find((t) => t.id === termId)?.name ?? '—'}</h2>
          <form onSubmit={onAddSection} className="flex gap-2">
            <Input name="code" placeholder="BSIT-2A" aria-label="New section code" required />
            <Button type="submit" loading={addSection.isPending} disabled={!termId}>Add</Button>
          </form>
          <Table head={['Code', 'Students', '']}>
            {sections.data?.data.map((s) => (
              <tr key={s.id}>
                <Td className="font-medium">{s.code}</Td><Td>{s.students_count ?? 0}</Td>
                <Td className="text-right"><Button size="sm" variant="ghost" onClick={() => confirm(`Delete section ${s.code}?`) && delSection.mutate(s.id)}>Delete</Button></Td>
              </tr>
            ))}
          </Table>
        </section>
      </div>
    </>
  );
}
