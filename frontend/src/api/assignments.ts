import { api, downloadFile } from './client';
import type { Assignment, Gradebook, GradeCategory, GradeItem, GradeRow, LatePolicy, Submission, SubmissionRow } from './types';

export interface AssignmentInput {
  title: string;
  instructions: string | null;
  due_at: string | null;
  max_points: number;
  allow_resubmit: boolean;
  max_files: number;
  late_policy: LatePolicy;
  grade_category_id: number | null;
  is_published?: boolean;
}

export interface CourseGrades extends GradeRow {
  course: { id: number; code: string; title: string };
  category_list: GradeCategory[];
  items: GradeItem[];
}

export const assignmentApi = {
  list: (courseId: number) => api.get<{ data: Assignment[] }>(`/courses/${courseId}/assignments`).then((r) => r.data.data),
  get: (id: number) => api.get<{ data: Assignment }>(`/assignments/${id}`).then((r) => r.data.data),
  create: (courseId: number, body: AssignmentInput) => api.post<Assignment>(`/courses/${courseId}/assignments`, body).then((r) => r.data),
  update: (id: number, body: Partial<AssignmentInput>) => api.patch<Assignment>(`/assignments/${id}`, body).then((r) => r.data),
  remove: (id: number) => api.delete(`/assignments/${id}`),
  submit: (id: number, files: File[], text: string, onProgress?: (pct: number) => void) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files[]', f));
    if (text.trim()) fd.append('text', text);
    return api.post<Submission>(`/assignments/${id}/submission`, fd, {
      onUploadProgress: (e) => onProgress?.(e.total ? Math.round((e.loaded / e.total) * 100) : 0),
    }).then((r) => r.data);
  },
  submissions: (id: number) => api.get<{ data: SubmissionRow[]; assignment: Assignment }>(`/assignments/${id}/submissions`).then((r) => r.data),
  grade: (id: number, studentId: number, body: { score: number; feedback: string | null; penalty_percent?: number | null }) =>
    api.put<Submission>(`/assignments/${id}/grades/${studentId}`, body).then((r) => r.data),
};

/** Private files are served by an authorized endpoint; a plain link sends the session cookie. */
export const fileHref = (url: string) => `${import.meta.env.VITE_API_BASE_URL ?? ''}${url}`;

export const gradesApi = {
  categories: (courseId: number) => api.get<{ data: GradeCategory[] }>(`/courses/${courseId}/grade-categories`).then((r) => r.data.data),
  saveCategories: (courseId: number, categories: Partial<GradeCategory>[]) =>
    api.put<{ data: GradeCategory[] }>(`/courses/${courseId}/grade-categories`, { categories }).then((r) => r.data.data),
  gradebook: (courseId: number) => api.get<Gradebook>(`/courses/${courseId}/gradebook`).then((r) => r.data),
  exportCsv: (courseId: number) => downloadFile(`/courses/${courseId}/gradebook/export.csv`, 'gradebook.csv'),
  mine: () => api.get<{ data: CourseGrades[] }>('/me/grades').then((r) => r.data.data),
};
