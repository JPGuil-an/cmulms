import { api } from './client';
import type { AuditLog, Paginated, Role, Section, SystemInfo, Term, User } from './types';

export interface UserInput {
  id_number: string;
  first_name: string;
  last_name: string;
  email?: string | null;
  role: Role;
}

export const adminApi = {
  users: (params: { q?: string; role?: string; locked?: boolean; page?: number }) =>
    api.get<Paginated<User>>('/admin/users', { params }).then((r) => r.data),
  createUser: (body: UserInput) =>
    api.post<{ user: User; temporary_password: string | null }>('/admin/users', body).then((r) => r.data),
  updateUser: (id: number, body: Partial<UserInput> & { is_active?: boolean; reset_password?: boolean }) =>
    api.patch<{ user: User; temporary_password: string | null }>(`/admin/users/${id}`, body).then((r) => r.data),
  unlock: (id: number) => api.post<{ user: User }>(`/admin/users/${id}/unlock`).then((r) => r.data),

  terms: () => api.get<Term[]>('/admin/terms').then((r) => r.data),
  saveTerm: (body: Partial<Term>, id?: number) =>
    (id ? api.patch<Term>(`/admin/terms/${id}`, body) : api.post<Term>('/admin/terms', body)).then((r) => r.data),
  deleteTerm: (id: number) => api.delete(`/admin/terms/${id}`),

  sections: (term_id?: number) =>
    api.get<Paginated<Section>>('/admin/sections', { params: { term_id } }).then((r) => r.data),
  saveSection: (body: Partial<Section>, id?: number) =>
    (id ? api.patch<Section>(`/admin/sections/${id}`, body) : api.post<Section>('/admin/sections', body)).then((r) => r.data),
  deleteSection: (id: number) => api.delete(`/admin/sections/${id}`),

  auditLogs: (params: { action?: string; from?: string; to?: string; page?: number }) =>
    api.get<Paginated<AuditLog>>('/admin/audit-logs', { params }).then((r) => r.data),
  system: () => api.get<SystemInfo>('/admin/system').then((r) => r.data),
};
