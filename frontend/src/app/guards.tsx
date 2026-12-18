import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { Role } from '@/api/types';
import { PageLoader } from '@/components/ui';
import { useAuth } from './auth';

/** UI convenience only; the API enforces every permission server-side. */
export function RequireAuth() {
  const { user, isLoading } = useAuth();
  const loc = useLocation();
  if (isLoading) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (user.must_change_password && loc.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  if (!user.must_change_password && user.privacy_ack_required) {
    return <Navigate to="/privacy" replace state={{ from: loc.pathname }} />;
  }
  return <Outlet />;
}

export function RequireRole({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Outlet />;
}
