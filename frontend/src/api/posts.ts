import { api } from './client';
import type { Attachment, Comment, Paginated, Post } from './types';

export interface PostInput {
  type: Post['type'];
  title: string;
  body?: string | null;
  is_pinned?: boolean;
  comments_enabled?: boolean;
  publish_at?: string | null;
  to_read?: boolean;
  due_at?: string | null;
  points?: number | null;
}

export const postsApi = {
  list: (courseId: number, page = 1) =>
    api.get<Paginated<Post>>(`/courses/${courseId}/posts`, { params: { page } }).then((r) => r.data),
  create: (courseId: number, body: PostInput) => api.post<Post>(`/courses/${courseId}/posts`, body).then((r) => r.data),
  update: (id: number, body: Partial<PostInput>) => api.patch<Post>(`/posts/${id}`, body).then((r) => r.data),
  remove: (id: number) => api.delete(`/posts/${id}`),
  addFile: (postId: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post<Attachment>(`/posts/${postId}/attachments`, fd).then((r) => r.data);
  },
  addLink: (postId: number, url: string, name?: string) =>
    api.post<Attachment>(`/posts/${postId}/attachments`, { url, name: name || undefined }).then((r) => r.data),
  removeAttachment: (id: number) => api.delete(`/attachments/${id}`),
  comments: (postId: number) => api.get<Paginated<Comment>>(`/posts/${postId}/comments`, { params: { per_page: 100 } }).then((r) => r.data),
  addComment: (postId: number, body: string) => api.post<Comment>(`/posts/${postId}/comments`, { body }).then((r) => r.data),
  removeComment: (id: number) => api.delete(`/comments/${id}`),
};

/** Attachment URLs from the API are server paths; prefix the API origin when it differs from the SPA's. */
export const attachmentHref = (a: Attachment) =>
  a.kind === 'link' ? a.url : `${import.meta.env.VITE_API_BASE_URL ?? ''}${a.url}`;
