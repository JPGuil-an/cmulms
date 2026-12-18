import { useServerClockStore } from '@/lib/serverClock';
import { api } from './client';
import type { AttendanceRecord, AttendanceRoster, AttendanceSession, AttendanceStatus } from './types';

export interface SessionInput {
  title: string;
  opens_at: string;
  closes_at: string;
  late_after: string | null;
  requires_code: boolean;
  code_rotates_minutes: number | null;
}

type WithClock<T> = { data: T; server_now: string };

function synced<T>(started: number, body: WithClock<T>): T {
  useServerClockStore.getState().sync(body.server_now, started);
  return body.data;
}

const get = <T,>(url: string) => {
  const started = Date.now();
  return api.get<WithClock<T>>(url).then((r) => synced(started, r.data));
};

export const attendanceApi = {
  list: (courseId: number) => get<AttendanceSession[]>(`/courses/${courseId}/attendance-sessions`),
  get: (id: number) => get<AttendanceSession>(`/attendance-sessions/${id}`),
  create: (courseId: number, body: SessionInput) =>
    api.post<WithClock<AttendanceSession>>(`/courses/${courseId}/attendance-sessions`, body).then((r) => r.data.data),
  update: (id: number, body: Partial<SessionInput>) =>
    api.patch<WithClock<AttendanceSession>>(`/attendance-sessions/${id}`, body).then((r) => r.data.data),
  remove: (id: number) => api.delete(`/attendance-sessions/${id}`),
  regenerateCode: (id: number) =>
    api.post<WithClock<AttendanceSession>>(`/attendance-sessions/${id}/code/regenerate`).then((r) => r.data.data),

  /** Server-side code check. Returns a short-lived, single-use capture token. */
  verifyCode: (id: number, code?: string) => {
    const started = Date.now();
    return api.post<{ token: string; expires_at: string; server_now: string }>(`/attendance-sessions/${id}/verify-code`, { code: code || null })
      .then((r) => {
        useServerClockStore.getState().sync(r.data.server_now, started);
        return r.data;
      });
  },
  /** The only upload: one still frame from the live camera, sent with the capture token. */
  submit: (id: number, token: string, photo: Blob) => {
    const fd = new FormData();
    fd.append('token', token);
    fd.append('photo', photo, 'capture.jpg');
    return api.post<AttendanceRecord>(`/attendance-sessions/${id}/submit`, fd).then((r) => r.data);
  },

  roster: (id: number) => {
    const started = Date.now();
    return api.get<AttendanceRoster>(`/attendance-sessions/${id}/records`).then((r) => {
      useServerClockStore.getState().sync(r.data.server_now, started);
      return r.data;
    });
  },
  override: (recordId: number, status: AttendanceStatus, reason: string) =>
    api.patch<AttendanceRecord>(`/attendance-records/${recordId}`, { status, reason }).then((r) => r.data),
  mark: (sessionId: number, userId: number, status: AttendanceStatus, reason: string) =>
    api.post<AttendanceRecord>(`/attendance-sessions/${sessionId}/records`, { user_id: userId, status, reason }).then((r) => r.data),
};

/** Photo URLs are short-lived signed server paths. */
export const photoSrc = (url: string) => `${import.meta.env.VITE_API_BASE_URL ?? ''}${url}`;
