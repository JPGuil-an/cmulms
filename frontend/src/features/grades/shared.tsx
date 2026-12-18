import type { GradeCell, GradeCategory, GradeItem, GradeRow } from '@/api/types';

export function cellText(c: GradeCell): string {
  switch (c.status) {
    case 'graded': return `${c.score}`;
    case 'missing': return '0';
    case 'submitted': return 'To grade';
    case 'hidden': return 'Not released';
    default: return '—';
  }
}

export function cellTitle(c: GradeCell, item: GradeItem): string {
  const base = `${item.title}: `;
  switch (c.status) {
    case 'graded': return `${base}${c.score} of ${c.max}${c.is_late ? ' (late)' : ''}`;
    case 'missing': return `${base}missing, counts as 0 (past due)`;
    case 'submitted': return `${base}submitted, not graded yet`;
    case 'hidden': return `${base}score not released yet`;
    default: return `${base}not due yet`;
  }
}

export function categoryPercent(row: GradeRow, cat: GradeCategory): number | null {
  return Array.isArray(row.categories) ? null : row.categories[cat.id] ?? null;
}

export const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v.toFixed(2)}%`);
