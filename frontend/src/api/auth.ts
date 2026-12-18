import { api } from './client';
import type { MeResponse } from './types';

export const authApi = {
  me: () => api.get<MeResponse>('/auth/me').then((r) => r.data),
  login: (id_number: string, password: string) =>
    api.post<MeResponse>('/auth/login', { id_number, password }).then((r) => r.data),
  logout: () => api.post('/auth/logout'),
  changePassword: (body: { current_password: string; password: string; password_confirmation: string }) =>
    api.post<MeResponse>('/auth/change-password', body).then((r) => r.data),
};
