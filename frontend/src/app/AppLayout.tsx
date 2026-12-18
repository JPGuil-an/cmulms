import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { NavLink, Outlet, useNavigate, useNavigation } from 'react-router-dom';
import { authApi } from '@/api/auth';
import type { Role } from '@/api/types';
import { cx } from '@/components/ui';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { useAuth } from './auth';

const NAV: { to: string; label: string; roles: Role[] }[] = [
  { to: '/', label: 'Dashboard', roles: ['admin', 'teacher', 'student'] },
  { to: '/courses', label: 'Courses', roles: ['admin', 'teacher', 'student'] },
  { to: '/grades', label: 'My grades', roles: ['student'] },
  { to: '/imports/students', label: 'Import students', roles: ['admin', 'teacher'] },
  { to: '/admin/users', label: 'Users', roles: ['admin'] },
  { to: '/admin/terms', label: 'Terms & sections', roles: ['admin'] },
  { to: '/admin/audit-logs', label: 'Audit log', roles: ['admin'] },
  { to: '/admin/system', label: 'System', roles: ['admin'] },
];

export default function AppLayout() {
  const { user, setSession } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const loading = useNavigation().state === 'loading';
  if (!user) return null;
  const items = user.must_change_password ? [] : NAV.filter((n) => n.roles.includes(user.role));

  const logout = async () => {
    try { await authApi.logout(); } finally {
      setSession(null);
      qc.clear();
      nav('/login', { replace: true });
    }
  };

  const link = ({ isActive }: { isActive: boolean }) =>
    cx('block rounded-md px-3 py-2 text-sm font-medium', isActive ? 'bg-brand-700 text-white' : 'text-brand-50 hover:bg-brand-700/60');

  return (
    <div className="min-h-screen md:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
      <aside className={cx('bg-brand-800 text-white md:block md:w-60 md:shrink-0', open ? 'block' : 'hidden')}>
        <div className="hidden px-5 py-5 md:block">
          <p className="text-xs uppercase tracking-wider text-brand-100">CMU CISC</p>
          <p className="text-lg font-bold">LMS</p>
        </div>
        <nav className="space-y-1 px-3 pb-4" aria-label="Main">
          {items.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} className={link} onClick={() => setOpen(false)}>{n.label}</NavLink>
          ))}
          <NavLink to="/change-password" className={link} onClick={() => setOpen(false)}>Change password</NavLink>
          <NavLink to="/privacy" className={link} onClick={() => setOpen(false)}>Privacy</NavLink>
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b bg-white px-4 py-3">
          <button type="button" className="rounded p-2 text-slate-700 hover:bg-slate-100 md:hidden" aria-label="Toggle menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>☰</button>
          <div className="ml-auto flex items-center gap-3 text-sm">
            {!user.must_change_password && <NotificationBell />}
            <div className="text-right">
              <p className="font-medium">{user.full_name}</p>
              <p className="text-xs capitalize text-slate-500">{user.role} · {user.id_number}</p>
            </div>
            <button type="button" onClick={logout} className="rounded-md px-3 py-1.5 text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">Log out</button>
          </div>
        </header>
        {loading && <div className="h-0.5 animate-pulse bg-brand-500" role="progressbar" aria-label="Loading page" />}
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
