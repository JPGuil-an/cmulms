import { api } from './client';
import type { AppNotification, Paginated } from './types';

type NotificationPage = Omit<Paginated<AppNotification>, 'links' | 'meta'> & {
  meta: Paginated<AppNotification>['meta'] & { unread_count: number };
};

export const notificationsApi = {
  list: (params: { unread?: boolean; page?: number } = {}) =>
    api.get<NotificationPage>('/me/notifications', { params: { ...params, unread: params.unread ? 1 : undefined } }).then((r) => r.data),
  read: (id: string) => api.post<{ unread_count: number }>(`/me/notifications/${id}/read`).then((r) => r.data),
  readAll: () => api.post<{ unread_count: number }>('/me/notifications/read-all').then((r) => r.data),
};
