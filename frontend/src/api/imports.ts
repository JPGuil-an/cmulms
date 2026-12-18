import { api, downloadFile } from './client';
import type { ImportBatch } from './types';

export const importsApi = {
  preview: (file: File, opts: { term_id?: number; course_id?: number; auto_create_sections?: boolean }) => {
    const fd = new FormData();
    fd.append('file', file);
    if (opts.term_id) fd.append('term_id', String(opts.term_id));
    if (opts.course_id) fd.append('course_id', String(opts.course_id));
    if (opts.auto_create_sections) fd.append('auto_create_sections', '1');
    return api.post<ImportBatch>('/imports/students/preview', fd).then((r) => r.data);
  },
  confirm: (id: number) => api.post<ImportBatch>(`/imports/students/${id}/confirm`).then((r) => r.data),
  get: (id: number) => api.get<ImportBatch>(`/imports/${id}`).then((r) => r.data),
  downloadErrors: (id: number) => downloadFile(`/imports/${id}/errors.csv`, `import-${id}-errors.csv`),
  downloadCredentials: (id: number) => downloadFile(`/imports/${id}/credentials.csv`, `import-${id}-default-passwords.csv`),
};
