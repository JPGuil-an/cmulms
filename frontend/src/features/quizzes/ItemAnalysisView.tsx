import { useQuery } from '@tanstack/react-query';
import { quizApi } from '@/api/quizzes';
import { Alert, Badge, EmptyState, PageLoader, cx } from '@/components/ui';

const pct = (n: number | null) => (n === null ? '—' : `${Math.round(n * 100)}%`);

/** Difficulty and discrimination per question, hardest first, with the answer distribution. */
export function ItemAnalysisView({ quizId }: { quizId: number }) {
  const q = useQuery({ queryKey: ['item-analysis', quizId], queryFn: () => quizApi.itemAnalysis(quizId) });
  if (q.isLoading) return <PageLoader />;
  if (q.error) return <Alert>{q.error.message}</Alert>;
  const a = q.data!;
  if (!a.students) return <EmptyState title="No graded attempts yet">Item analysis appears once students have submitted.</EmptyState>;

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-700">
        Based on each student&rsquo;s first graded attempt ({a.students} student{a.students === 1 ? '' : 's'}).
        {a.score && <> Mean {a.score.mean} ({a.score.mean_percent}%), median {a.score.median}, range {a.score.min}–{a.score.max}.</>}
      </p>
      <details className="rounded-md bg-slate-50 p-3 text-sm text-slate-700">
        <summary className="cursor-pointer font-medium">How to read this</summary>
        <p className="mt-2"><strong>Correct</strong> (difficulty index) is the share of students who answered the question correctly. Below 30% is hard; above 90% is easy.</p>
        <p className="mt-1"><strong>Discrimination</strong> compares the top 27% of students with the bottom 27%: near 1 means strong students got it right and weak ones did not; below 0.2 (or negative) means the question may be unclear or keyed wrongly. It needs at least 4 students who saw the question.</p>
        <p className="mt-1">Questions are drawn at random, so each one is analysed over the students who received it.</p>
      </details>
      <ol className="space-y-3">
        {a.items.map((it) => {
          const max = Math.max(1, ...it.options.map((o) => o.count), it.unanswered);
          return (
            <li key={it.question_id} className="rounded-lg bg-white p-4 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="whitespace-pre-wrap font-medium">{it.body}{it.deleted && <span className="ml-2 text-xs text-slate-500">(deleted)</span>}</p>
                <div className="flex shrink-0 flex-wrap gap-1.5">
                  {it.difficulty !== null && it.difficulty < 0.3 && <Badge tone="red">Hard</Badge>}
                  {it.difficulty !== null && it.difficulty > 0.9 && <Badge tone="sky">Easy</Badge>}
                  {it.discrimination !== null && it.discrimination < 0.2 && <Badge tone="amber">Review wording / key</Badge>}
                </div>
              </div>
              <p className="mt-1 text-sm text-slate-600 tabular-nums">
                Correct {pct(it.difficulty)} ({it.correct}/{it.attempts}) · Discrimination {it.discrimination ?? '—'}
              </p>
              <ul className="mt-2 space-y-1 text-sm">
                {it.options.map((o, k) => (
                  <li key={o.id} className="grid grid-cols-[1fr_auto] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_10rem_2.5rem]">
                    <span className={cx(o.is_correct && 'font-medium text-green-800')}>{String.fromCharCode(65 + k)}. {o.body}{o.is_correct && ' ✓'}</span>
                    <span className="hidden h-2 rounded bg-slate-100 sm:block" aria-hidden="true">
                      <span className={cx('block h-2 rounded', o.is_correct ? 'bg-green-600' : 'bg-slate-400')} style={{ width: `${(o.count / max) * 100}%` }} />
                    </span>
                    <span className="text-right tabular-nums">{o.count}</span>
                  </li>
                ))}
                {it.unanswered > 0 && <li className="text-slate-500">Not answered: {it.unanswered}</li>}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
