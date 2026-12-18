import type { Assignment, Submission } from '@/api/types';
import { Badge } from '@/components/ui';

export function latePolicyText(a: Pick<Assignment, 'late_policy' | 'due_at'>): string {
  const p = a.late_policy;
  if (!a.due_at) return 'No due date.';
  if (!p.accept_late) return 'Late work is not accepted.';
  const pen = p.penalty_per_day > 0 ? `${p.penalty_per_day}% off per day late` : 'no late penalty';
  return `Late work accepted (${pen}${p.max_late_days ? `, up to ${p.max_late_days} day${p.max_late_days === 1 ? '' : 's'}` : ''}).`;
}

export function submissionBadge(s: Submission | null | undefined, a: Pick<Assignment, 'is_past_due'>) {
  if (s?.graded_at) return <Badge tone="green">Graded</Badge>;
  if (s?.submitted_at) return s.is_late ? <Badge tone="amber">Submitted late</Badge> : <Badge tone="sky">Submitted</Badge>;
  return a.is_past_due ? <Badge tone="red">Missing</Badge> : <Badge>Not submitted</Badge>;
}

export function scoreText(s: Submission | null | undefined, max: number): string {
  if (!s?.graded_at || s.final_score === null) return '—';
  return s.penalty_percent > 0 ? `${s.final_score} / ${max} (${s.score} − ${s.penalty_percent}% late)` : `${s.final_score} / ${max}`;
}
