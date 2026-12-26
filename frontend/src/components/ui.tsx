import { Link } from 'react-router-dom';
import { forwardRef, useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export { cx };

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
const variants: Record<Variant, string> = {
  primary: 'bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60',
  secondary: 'bg-[#ced4da] text-ink hover:bg-[#b8c1ca] disabled:opacity-60',
  danger: 'bg-[#ca3120] text-white hover:bg-[#a8291b] disabled:bg-[#ca3120]/60',
  ghost: 'text-brand-600 hover:bg-brand-50 hover:text-brand-800 disabled:opacity-50',
};

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean; size?: 'sm' | 'md' }>(
  function Button({ variant = 'primary', loading, size = 'md', className, children, disabled, type = 'button', ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        className={cx(
          'inline-flex items-center justify-center gap-2 rounded-lg font-normal transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-600/30 disabled:cursor-not-allowed',
          size === 'sm' ? 'px-2.5 py-1 text-sm' : 'px-3.5 py-1.5 text-[0.95rem]',
          variants[variant],
          className,
        )}
        {...rest}
      >
        {loading && <Spinner className="h-4 w-4" />}
        {children}
      </button>
    );
  },
);

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg className={cx('animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  );
}

export function PageLoader() {
  return (
    <div className="flex justify-center py-16 text-brand-600" role="status" aria-label="Loading">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

interface FieldProps {
  label: string;
  error?: string;
  hint?: ReactNode;
  children: (id: string, describedBy?: string) => ReactNode;
}
export function Field({ label, error, hint, children }: FieldProps) {
  const id = useId();
  const descId = error || hint ? `${id}-desc` : undefined;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-[0.95rem] text-ink">{label}</label>
      {children(id, descId)}
      {error ? (
        <p id={descId} className="text-sm text-[#ca3120]">{error}</p>
      ) : hint ? (
        <p id={descId} className="text-sm text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

/** Full width unless the caller sets its own width class (w-40, w-auto, …). */
const width = (c?: string) => (c && /(^|\s)w-/.test(c) ? '' : 'w-full');
const inputCls = 'block rounded-lg border border-[#8f959e] bg-white px-3 py-1.5 text-[0.95rem] text-ink placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-600/25 disabled:bg-[#e9ecef]';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...rest }, ref) {
    return <input ref={ref} aria-invalid={invalid || undefined} className={cx(inputCls, width(className), invalid && 'border-[#ca3120]', className)} {...rest} />;
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function Textarea({ className, invalid, rows = 3, ...rest }, ref) {
    return <textarea ref={ref} rows={rows} aria-invalid={invalid || undefined} className={cx(inputCls, width(className), invalid && 'border-[#ca3120]', className)} {...rest} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...rest }, ref) {
  return <select ref={ref} className={cx(inputCls, width(className), 'pr-8', className)} {...rest} />;
});

export function Alert({ tone = 'error', children, title }: { tone?: 'error' | 'warning' | 'success' | 'info'; children: ReactNode; title?: string }) {
  const tones = {
    error: 'bg-[#f4d6d2] text-[#691911] border-[#efc1bc]',
    warning: 'bg-[#fcefdc] text-[#7d5a29] border-[#fbe8cd]',
    success: 'bg-[#d7e6d6] text-[#1c3f1a] border-[#c7dcc6]',
    info: 'bg-[#dbe9f4] text-[#164d6f] border-[#cde0ef]',
  };
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('rounded-lg border px-4 py-3 text-[0.95rem]', tones[tone])}>
      {title && <p className="font-semibold">{title}</p>}
      <div>{children}</div>
    </div>
  );
}

export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'green' | 'red' | 'amber' | 'sky' }) {
  const tones = {
    slate: 'bg-[#e9ecef] text-ink', green: 'bg-[#d7e6d6] text-[#1c3f1a]', red: 'bg-[#f4d6d2] text-[#691911]',
    amber: 'bg-[#fcefdc] text-[#7d5a29]', sky: 'bg-[#dbe9f4] text-[#164d6f]',
  };
  return <span className={cx('inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold', tones[tone])}>{children}</span>;
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('rounded-lg border border-line bg-white', className)}>{children}</div>;
}

export interface Crumb { label: string; to?: string }

/** Moodle-style page header: breadcrumb trail, large title, and actions on the right. */
export function PageHeader({ title, subtitle, actions, crumbs }: { title: string; subtitle?: ReactNode; actions?: ReactNode; crumbs?: Crumb[] }) {
  return (
    <div className="mb-6">
      {crumbs && crumbs.length > 0 && <Breadcrumbs items={crumbs} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[1.85rem] font-bold leading-tight text-ink">{title}</h1>
          {subtitle && <p className="mt-1.5 text-[0.95rem] text-slate-600">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-2 text-sm">
      <ol className="flex flex-wrap items-center gap-1 text-slate-600">
        {items.map((c, i) => (
          <li key={i} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden="true" className="text-slate-400">/</span>}
            {c.to && i < items.length - 1
              ? <Link to={c.to} className="text-brand-600 hover:underline">{c.label}</Link>
              : <span aria-current={i === items.length - 1 ? 'page' : undefined}>{c.label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** A white block with a bold title, like a Moodle dashboard block. */
export function Block({ title, actions, children, className, id }: { title: string; actions?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  const hid = useId();
  return (
    <section aria-labelledby={id ?? hid} className={cx('rounded-lg border border-line bg-white p-5', className)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id={id ?? hid} className="text-[1.3rem] font-bold text-ink">{title}</h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

function EmptyIcon() {
  return (
    <svg viewBox="0 0 64 48" className="mx-auto h-12 w-16 text-slate-300" aria-hidden="true">
      <rect x="6" y="10" width="52" height="34" rx="4" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M6 22h16l4 6h12l4-6h16" fill="none" stroke="currentColor" strokeWidth="3" />
    </svg>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-white p-10 text-center">
      <EmptyIcon />
      <p className="mt-3 font-semibold text-ink">{title}</p>
      {children && <div className="mt-2 text-sm text-slate-500">{children}</div>}
    </div>
  );
}

/** Accessible modal: focus moves in, Escape closes, focus returns on close. */
export function Modal({ open, onClose, title, children, footer, wide }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Callers usually pass an inline onClose; keep it in a ref so re-renders (typing in a field)
  // do not re-run the effect and pull focus back to the first field.
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('input,select,textarea,button:not([data-close])');
    (first ?? ref.current)?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-start sm:pt-16" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className={cx('max-h-[85vh] w-full overflow-y-auto rounded-lg border border-black/20 bg-white shadow-lg focus:outline-none', wide ? 'max-w-3xl' : 'max-w-lg')}>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 id={titleId} className="text-[1.3rem] font-bold text-ink">{title}</h2>
          <button data-close type="button" onClick={onClose} className="rounded p-1.5 text-slate-500 hover:bg-[#e9ecef] hover:text-ink" aria-label="Close"><svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button>
        </div>
        <div className="px-4 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-white">
      <table className="min-w-full text-[0.95rem]">
        <thead>
          <tr className="border-b-2 border-line">{head.map((h, i) => <th key={i} scope="col" className="px-3 py-2.5 text-left font-bold text-ink">{h}</th>)}</tr>
        </thead>
        <tbody className="[&>tr]:border-t [&>tr]:border-line [&>tr:nth-child(odd)]:bg-black/[0.03] [&>tr:hover]:bg-black/[0.06]">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}

export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => (
  <td className={cx('px-3 py-2.5 align-top', className)}>{children}</td>
);
