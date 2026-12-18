import { attachmentHref } from '@/api/posts';
import type { Attachment } from '@/api/types';

export function formatSize(bytes: number | null): string {
  if (bytes == null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function AttachmentList({ items }: { items: Attachment[] }) {
  if (!items.length) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2" aria-label="Attachments">
      {items.map((a) => (
        <li key={a.id}>
          <a
            href={attachmentHref(a)}
            {...(a.kind === 'link' ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : { download: a.name })}
            className="inline-flex max-w-xs items-center gap-2 rounded-md bg-slate-50 px-3 py-1.5 text-sm ring-1 ring-slate-200 hover:bg-slate-100"
          >
            <span aria-hidden="true">{a.kind === 'link' ? '🔗' : '📄'}</span>
            <span className="truncate">{a.name}</span>
            {a.kind === 'file' && <span className="shrink-0 text-xs text-slate-500">{formatSize(a.size)}</span>}
          </a>
        </li>
      ))}
    </ul>
  );
}
