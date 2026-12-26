import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigation } from 'react-router-dom';
import { authApi } from '@/api/auth';
import type { Role, User } from '@/api/types';
import { cx } from '@/components/ui';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { useAuth } from './auth';

/** Primary navigation (Moodle-style top bar). Admin pages get their own secondary tabs below. */
const NAV: { to: string; label: string; roles: Role[]; match?: string }[] = [
  { to: '/', label: 'Dashboard', roles: ['admin', 'teacher', 'student'] },
  { to: '/courses', label: 'My courses', roles: ['admin', 'teacher', 'student'] },
  { to: '/grades', label: 'My grades', roles: ['student'] },
  { to: '/imports/students', label: 'Import students', roles: ['admin', 'teacher'] },
  { to: '/admin/users', label: 'Site administration', roles: ['admin'], match: '/admin' },
];

const ADMIN_TABS = [
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/terms', label: 'Terms & sections' },
  { to: '/admin/audit-logs', label: 'Audit log' },
  { to: '/admin/system', label: 'System' },
];

export default function AppLayout() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [drawer, setDrawer] = useState(false);
  const loading = useNavigation().state === 'loading';
  useEffect(() => setDrawer(false), [pathname]);
  if (!user) return null;
  const items = user.must_change_password ? [] : NAV.filter((n) => n.roles.includes(user.role));

  const isActive = (n: (typeof NAV)[number]) =>
    n.match ? pathname.startsWith(n.match) : n.to === '/' ? pathname === '/' : pathname === n.to || pathname.startsWith(`${n.to}/`);

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[60] focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:shadow">Skip to content</a>

      <header className="sticky top-0 z-30 h-[60px] bg-white shadow-nav">
        <div className="flex h-full items-center gap-2 px-3 sm:px-4">
          {items.length > 0 && (
            <button type="button" className="rounded-lg p-2 text-ink hover:bg-[#e9ecef] md:hidden" aria-label="Toggle menu" aria-expanded={drawer} onClick={() => setDrawer((o) => !o)}>
              <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
          )}
          <Link to="/" className="mr-3 flex items-center gap-2 text-ink hover:text-ink" aria-label="CMU CISC LMS home">
            <LogoMark />
            <span className="hidden text-[1.05rem] font-bold tracking-tight sm:inline">CMU CISC <span className="font-normal text-slate-600">LMS</span></span>
          </Link>

          {drawer && <div className="fixed inset-0 top-[60px] z-30 bg-black/40 md:hidden" onClick={() => setDrawer(false)} aria-hidden="true" />}
          <nav aria-label="Main"
            className={cx(
              drawer ? 'fixed bottom-0 left-0 top-[60px] z-40 flex w-72 flex-col gap-1 overflow-y-auto bg-white p-3 shadow-lg' : 'hidden',
              'md:static md:z-auto md:flex md:h-full md:w-auto md:flex-row md:gap-0 md:overflow-visible md:bg-transparent md:p-0 md:shadow-none',
            )}>
            {items.map((n) => {
              const active = isActive(n);
              return (
                <Link key={n.to} to={n.to} aria-current={active ? 'page' : undefined}
                  className={cx(
                    'flex items-center whitespace-nowrap text-[0.95rem] text-ink hover:text-ink',
                    'rounded-lg px-3 py-2 hover:bg-[#e9ecef] md:h-full md:rounded-none md:border-b-[3px] md:px-3 md:pt-[3px] md:hover:bg-transparent',
                    active ? 'bg-brand-50 font-semibold md:border-brand-600 md:bg-transparent' : 'md:border-transparent md:hover:border-[#ced4da]',
                  )}>
                  {n.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-1 text-sm">
            {!user.must_change_password && <NotificationBell />}
            <span className="mx-1 hidden h-6 w-px bg-line sm:block" aria-hidden="true" />
            <UserMenu user={user} />
          </div>
        </div>
        {loading && <div className="absolute inset-x-0 bottom-0 h-0.5 animate-pulse bg-brand-500" role="progressbar" aria-label="Loading page" />}
      </header>

      {pathname.startsWith('/admin') && user.role === 'admin' && <AdminTabs />}

      <main id="main" className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
        <Outlet />
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-2 px-4 py-5 text-sm text-slate-600 sm:px-8">
          <p>Central Mindanao University · College of Information Sciences and Computing</p>
          <p className="flex gap-4">
            <Link to="/privacy">Privacy notice</Link>
            <span>You are logged in as {user.full_name}</span>
          </p>
        </div>
      </footer>
    </div>
  );
}

/** Secondary navigation for Site administration, styled like Moodle's secondary tabs. */
function AdminTabs() {
  return (
    <div className="border-b border-line bg-white">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-8">
        <nav aria-label="Site administration" className="-mb-px flex gap-1 overflow-x-auto">
          {ADMIN_TABS.map((t) => (
            <NavLink key={t.to} to={t.to}
              className={({ isActive }) => cx('whitespace-nowrap border-b-[3px] px-3 py-3 text-[0.95rem] text-ink hover:text-ink', isActive ? 'border-brand-600 font-semibold' : 'border-transparent hover:border-[#ced4da]')}>
              {t.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}

function UserMenu({ user }: { user: User }) {
  const { setSession } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const initials = `${user.first_name?.[0] ?? ''}${user.last_name?.[0] ?? ''}`.toUpperCase() || '?';

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const logout = async () => {
    try { await authApi.logout(); } finally {
      setSession(null);
      qc.clear();
      nav('/login', { replace: true });
    }
  };

  const item = 'block w-full px-4 py-2 text-left text-[0.95rem] text-ink hover:bg-brand-600 hover:text-white';
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="true" aria-expanded={open} aria-label={`User menu for ${user.full_name}`}
        className="flex items-center gap-1.5 rounded-lg p-1 hover:bg-[#e9ecef]">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e9ecef] text-sm font-semibold text-ink" aria-hidden="true">{initials}</span>
        <svg viewBox="0 0 12 12" className="h-3 w-3 text-slate-600" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      </button>
      {open && (
        <div className="absolute right-0 mt-1 w-64 overflow-hidden rounded-lg border border-black/15 bg-white py-1 shadow-lg">
          <div className="border-b border-line px-4 py-2.5">
            <p className="font-semibold text-ink">{user.full_name}</p>
            <p className="text-xs capitalize text-slate-600">{user.role} · {user.id_number}</p>
          </div>
          {user.role === 'student' && !user.must_change_password && <Link to="/grades" className={item} onClick={() => setOpen(false)}>Grades</Link>}
          <Link to="/privacy" className={item} onClick={() => setOpen(false)}>Privacy</Link>
          <Link to="/change-password" className={item} onClick={() => setOpen(false)}>Change password</Link>
          <div className="my-1 border-t border-line" />
          <button type="button" onClick={logout} className={item}>Log out</button>
        </div>
      )}
    </div>
  );
}

/** Our own simple mark: a shield-like square with "CMU" (not the university seal, not Moodle's logo). */
export function LogoMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="7" fill="#0f6cbf" />
      <path d="M7 22V11l9-4 9 4v11" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
      <path d="M11 22v-6h10v6" fill="none" stroke="#f9b233" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
