import { useServerClockStore } from '@/lib/serverClock';
import { api } from './client';
import type { AikenPreview, AttemptView, Disclosure, Question, QuestionPool, Quiz, QuizAttemptsRow, QuizRule } from './types';

const clock = <T extends { server_now: string }>(started: number, data: T) => {
  useServerClockStore.getState().sync(data.server_now, started);
  return data;
};

export interface QuestionInput {
  type: Question['type'];
  body: string;
  points: number;
  difficulty: Question['difficulty'];
  explanation: string | null;
  options: { body: string; is_correct: boolean }[];
}

export type QuizInput = Partial<Omit<Quiz, 'id' | 'course_id' | 'state' | 'question_count' | 'total_points' | 'rules' | 'my' | 'can' | 'attempts_count' | 'disclosure_version'>> & {
  rules?: Pick<QuizRule, 'pool_id' | 'pick_count' | 'points_override'>[];
};

function aikenBody(source: File | string, points?: number) {
  const fd = new FormData();
  if (typeof source === 'string') fd.append('text', source);
  else fd.append('file', source);
  if (points) fd.append('points', String(points));
  return fd;
}

export const bankApi = {
  pools: (courseId: number) => api.get<QuestionPool[]>(`/courses/${courseId}/pools`).then((r) => r.data),
  pool: (id: number) => api.get<QuestionPool>(`/pools/${id}`).then((r) => r.data),
  createPool: (courseId: number, body: { name: string; description?: string | null }) =>
    api.post<QuestionPool>(`/courses/${courseId}/pools`, body).then((r) => r.data),
  updatePool: (id: number, body: { name?: string; description?: string | null }) => api.patch<QuestionPool>(`/pools/${id}`, body).then((r) => r.data),
  removePool: (id: number) => api.delete(`/pools/${id}`),
  createQuestion: (poolId: number, body: QuestionInput) => api.post<Question>(`/pools/${poolId}/questions`, body).then((r) => r.data),
  updateQuestion: (id: number, body: Partial<QuestionInput>) => api.patch<Question>(`/questions/${id}`, body).then((r) => r.data),
  duplicateQuestion: (id: number) => api.post<Question>(`/questions/${id}/duplicate`).then((r) => r.data),
  removeQuestion: (id: number) => api.delete(`/questions/${id}`),
  aikenPreview: (poolId: number, source: File | string) =>
    api.post<AikenPreview>(`/pools/${poolId}/import-aiken/preview`, aikenBody(source)).then((r) => r.data),
  aikenImport: (poolId: number, source: File | string, points?: number) =>
    api.post<{ imported: number }>(`/pools/${poolId}/import-aiken/confirm`, aikenBody(source, points)).then((r) => r.data),
};

export const quizApi = {
  list: (courseId: number) => {
    const t = Date.now();
    return api.get<{ data: Quiz[]; server_now: string }>(`/courses/${courseId}/quizzes`).then((r) => clock(t, r.data).data);
  },
  get: (id: number) => {
    const t = Date.now();
    return api.get<{ data: Quiz; server_now: string }>(`/quizzes/${id}`).then((r) => clock(t, r.data).data);
  },
  create: (courseId: number, body: QuizInput) => api.post<Quiz>(`/courses/${courseId}/quizzes`, body).then((r) => r.data),
  update: (id: number, body: QuizInput) => api.patch<Quiz>(`/quizzes/${id}`, body).then((r) => r.data),
  remove: (id: number) => api.delete(`/quizzes/${id}`),
  disclosure: (id: number) => api.get<Disclosure>(`/quizzes/${id}/disclosure`).then((r) => r.data),
  attempts: (id: number) => {
    const t = Date.now();
    return api.get<{ data: QuizAttemptsRow[]; server_now: string }>(`/quizzes/${id}/attempts`).then((r) => clock(t, r.data).data);
  },
  extraAttempt: (id: number, userId: number, reason: string) =>
    api.post<{ attempts_allowed: number }>(`/quizzes/${id}/extra-attempt`, { user_id: userId, reason }).then((r) => r.data),
};

export const attemptApi = {
  /** Start a new attempt or resume the one in progress. */
  start: (quizId: number, disclosureVersion: string, fingerprint?: string) => {
    const t = Date.now();
    return api.post<AttemptView>(`/quizzes/${quizId}/attempts`, { disclosure_accepted: true, disclosure_version: disclosureVersion, fingerprint })
      .then((r) => clock(t, r.data));
  },
  get: (id: number) => {
    const t = Date.now();
    return api.get<AttemptView>(`/attempts/${id}`).then((r) => clock(t, r.data));
  },
  saveAnswer: (id: number, questionId: number, optionId: number | null, seq: number) => {
    const t = Date.now();
    return api.put<{ question_id: number; option_id: number | null; client_seq: number; applied: boolean; ends_at: string | null;
      remaining_seconds: number | null; server_now: string }>(`/attempts/${id}/answers/${questionId}`, { option_id: optionId, client_seq: seq })
      .then((r) => clock(t, r.data));
  },
  submit: (id: number, fingerprint?: string) =>
    api.post<AttemptView>(`/attempts/${id}/submit`, { honesty_accepted: true, fingerprint }).then((r) => r.data),
  extraTime: (id: number, minutes: number, reason: string) => api.post<AttemptView>(`/attempts/${id}/extra-time`, { minutes, reason }).then((r) => r.data),
  reopen: (id: number, minutes: number, reason: string) => api.post<AttemptView>(`/attempts/${id}/reopen`, { minutes, reason }).then((r) => r.data),
  forceSubmit: (id: number, reason: string) => api.post<AttemptView>(`/attempts/${id}/force-submit`, { reason }).then((r) => r.data),
};
