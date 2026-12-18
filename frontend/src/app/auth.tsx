import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { authApi } from '@/api/auth';
import { ApiError, onApiError } from '@/api/client';
import type { MeResponse, Role, User } from '@/api/types';
import { useServerClockStore } from '@/lib/serverClock';

export const ME_KEY = ['auth', 'me'] as const;

/** Current session. `user` is null when logged out. */
export function useAuth() {
  const qc = useQueryClient();
  const sync = useServerClockStore((s) => s.sync);
  const q = useQuery({
    queryKey: ME_KEY,
    queryFn: async (): Promise<MeResponse | null> => {
      const started = Date.now();
      try {
        const res = await authApi.me();
        sync(res.server_now, started);
        return res;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });

  return {
    user: q.data?.user ?? null,
    isLoading: q.isLoading,
    error: q.error,
    setSession: (res: MeResponse | null) => {
      if (res) sync(res.server_now);
      qc.setQueryData(ME_KEY, res);
    },
  };
}

export const hasRole = (user: User | null, ...roles: Role[]) => !!user && roles.includes(user.role);

/** Keeps the session in sync with global API errors (expired session, forced password change). */
export function useAuthEvents() {
  const qc = useQueryClient();
  useEffect(
    () =>
      onApiError((e) => {
        if (e.status === 401) {
          qc.setQueryData(ME_KEY, null);
        } else if (e.status === 403 && e.code === 'password_change_required') {
          const cur = qc.getQueryData<MeResponse | null>(ME_KEY);
          if (cur) qc.setQueryData(ME_KEY, { ...cur, user: { ...cur.user, must_change_password: true } });
        } else if (e.status === 403 && e.code === 'privacy_ack_required') {
          const cur = qc.getQueryData<MeResponse | null>(ME_KEY);
          if (cur) qc.setQueryData(ME_KEY, { ...cur, user: { ...cur.user, privacy_ack_required: true } });
        }
      }),
    [qc],
  );
}
