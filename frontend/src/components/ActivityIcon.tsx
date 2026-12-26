import { cx } from './ui';

/**
 * Coloured activity icons, grouped by purpose the way Moodle does it
 * (assessment, content, communication, administration). The glyphs are our own simple drawings.
 */
type Purpose = 'assessment' | 'content' | 'communication' | 'administration';

const PURPOSE: Record<Purpose, string> = {
  assessment: 'bg-[#e0407e]',
  content: 'bg-[#2f8fd8]',
  communication: 'bg-[#0f9b6c]',
  administration: 'bg-[#5b5fe0]',
};

const KIND: Record<string, { purpose: Purpose; path: string }> = {
  // Clipboard with a tick
  quiz: { purpose: 'assessment', path: 'M9 4h6v2H9zM7 5H5v15h14V5h-2v3H7zM8.5 13l2.5 2.5L16 10.5' },
  // Page with a folded corner and an upward arrow (hand in)
  assignment: { purpose: 'assessment', path: 'M6 3h8l4 4v14H6zM14 3v4h4M12 18v-7M9 14l3-3 3 3' },
  // Open book
  reading: { purpose: 'content', path: 'M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1zM12 6v14' },
  material: { purpose: 'content', path: 'M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1zM12 6v14' },
  // Calendar with a check
  attendance: { purpose: 'administration', path: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M9 15l2 2 4-4' },
  // Megaphone
  announcement: { purpose: 'communication', path: 'M4 10v4h3l7 4V6L7 10zM17 9c1.5 1 1.5 5 0 6' },
  post: { purpose: 'communication', path: 'M4 5h16v11H9l-5 4z' },
  // Bar chart
  grades: { purpose: 'administration', path: 'M5 20V10M10 20V4M15 20v-7M20 20V8' },
  // Stack of cards
  bank: { purpose: 'assessment', path: 'M5 7h14v12H5zM7 4h10M8 11h8M8 15h5' },
  // People
  roster: { purpose: 'administration', path: 'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3.5 2.5-6 6-6s6 2.5 6 6M16 5a3 3 0 010 6M18 14c2 .8 3 3 3 6' },
};

export function ActivityIcon({ type, size = 'md', className }: { type: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const k = KIND[type] ?? KIND.post;
  const box = size === 'sm' ? 'h-6 w-6 rounded' : size === 'lg' ? 'h-12 w-12 rounded-lg' : 'h-9 w-9 rounded-md';
  const icon = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-7 w-7' : 'h-5 w-5';
  return (
    <span className={cx('inline-flex shrink-0 items-center justify-center text-white', PURPOSE[k.purpose], box, className)} aria-hidden="true">
      <svg viewBox="0 0 24 24" className={icon} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={k.path} />
      </svg>
    </span>
  );
}
