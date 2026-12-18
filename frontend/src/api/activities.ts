import { useServerClockStore } from '@/lib/serverClock';
import { api } from './client';
import type { Activity, ProgressStatus, StaffDashboard, StudentDashboard } from './types';

/** Every response that carries server_now re-syncs the clock offset used by countdowns. */
async function timed<T extends { server_now: string }>(req: () => Promise<{ data: T }>): Promise<T> {
  const started = Date.now();
  const { data } = await req();
  useServerClockStore.getState().sync(data.server_now, started);
  return data;
}

export const activitiesApi = {
  dashboard: () => timed(() => api.get<StudentDashboard | StaffDashboard>('/me/dashboard')),
  forCourse: (courseId: number) =>
    timed(() => api.get<{ data: Activity[]; server_now: string }>(`/courses/${courseId}/activities`)).then((r) => r.data),
  setProgress: (id: number, status: Exclude<ProgressStatus, 'late' | 'missed'>) =>
    timed(() => api.post<{ activity_id: number; status: ProgressStatus; completed_at: string | null; server_now: string }>(
      `/activities/${id}/progress`, { status })),
};
