import { api } from './client';
import type { PrivacyNotice } from './types';

export const privacyApi = {
  notice: () => api.get<PrivacyNotice>('/privacy').then((r) => r.data),
  acknowledge: (version: string) => api.post<{ privacy_ack_version: string; privacy_ack_at: string }>('/privacy/acknowledge', { version }).then((r) => r.data),
  consents: () => api.get<{ data: { document_type: string; version: string; accepted_at: string; ip: string | null }[] }>('/me/consents').then((r) => r.data.data),
};
