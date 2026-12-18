import { api } from './client';
import type { Course, Paginated, RosterEntry, Section, Term, User } from './types';

export interface CourseInput {
  code: string;
  title: string;
  description?: string | null;
  term_id?: number | null;
  teacher_id?: number | null;
}

export const coursesApi = {
  list: (params: { include_archived?: boolean; term_id?: number } = {}) =>
    api.get<Paginated<Course>>('/courses', { params }).then((r) => r.data),
  get: (id: number) => api.get<Course>(`/courses/${id}`).then((r) => r.data),
  create: (body: CourseInput) => api.post<Course>('/courses', body).then((r) => r.data),
  update: (id: number, body: Partial<CourseInput> & { is_archived?: boolean; co_teacher_ids?: number[] }) =>
    api.patch<Course>(`/courses/${id}`, body).then((r) => r.data),
  remove: (id: number) => api.delete(`/courses/${id}`),
  roster: (id: number, params: { q?: string; section?: string; include_dropped?: boolean } = {}) =>
    api.get<Paginated<RosterEntry>>(`/courses/${id}/roster`, { params: { per_page: 500, ...params } }).then((r) => r.data),
  enroll: (id: number, body: { user_ids?: number[]; id_numbers?: string[]; section_codes?: string[] }) =>
    api.post<{ enrolled: number; not_found: string[] }>(`/courses/${id}/enroll`, body).then((r) => r.data),
  drop: (courseId: number, userId: number) => api.delete(`/courses/${courseId}/enrollments/${userId}`),
};

export const lookupApi = {
  terms: () => api.get<Term[]>('/terms').then((r) => r.data),
  sections: (term_id?: number) => api.get<Section[]>('/sections', { params: { term_id } }).then((r) => r.data),
  students: (q: string) => api.get<User[]>('/students/search', { params: { q } }).then((r) => r.data),
  teachers: () => api.get<User[]>('/teachers').then((r) => r.data),
};
