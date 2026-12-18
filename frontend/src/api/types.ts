export type Role = 'admin' | 'teacher' | 'student';

export interface User {
  id: number;
  id_number: string;
  first_name: string;
  last_name: string;
  full_name: string;
  role: Role;
  email?: string | null;
  must_change_password?: boolean;
  is_active?: boolean;
  locked_until?: string | null;
  is_locked?: boolean;
  last_login_at?: string | null;
  last_activity_at?: string | null;
}

export interface MeResponse {
  user: User;
  server_now: string;
}

export interface Term {
  id: number;
  name: string;
  school_year: string;
  semester: '1st' | '2nd' | 'summer';
  starts_on: string | null;
  ends_on: string | null;
  is_current: boolean;
}

export interface Section {
  id: number;
  term_id: number;
  code: string;
  name: string | null;
  students_count?: number;
  term?: Term;
}

export interface Course {
  id: number;
  code: string;
  title: string;
  description: string | null;
  is_archived: boolean;
  term?: Term | null;
  teacher?: User;
  co_teachers?: User[];
  sections?: Section[];
  students_count?: number;
  can: { update: boolean; manage: boolean };
}

export interface RosterEntry {
  enrollment_id: number;
  status: 'active' | 'dropped';
  section: string | null;
  enrolled_at: string;
  user: User;
}

export interface Paginated<T> {
  data: T[];
  meta: { current_page: number; last_page: number; per_page: number; total: number };
  links: Record<string, string | null>;
}

export interface ImportRow {
  line: number;
  id_number: string;
  section_code: string;
  first_name: string;
  last_name: string;
  full_name: string;
  action: 'create' | 'update';
}

export interface ImportError {
  line: number;
  id_number: string;
  raw: string;
  message: string;
}

export interface ImportBatch {
  id: number;
  type: string;
  filename: string;
  status: 'previewed' | 'queued' | 'processing' | 'completed' | 'failed';
  total_rows: number;
  success_rows: number;
  error_rows: number;
  options: { term_id: number; course_id: number | null; auto_create_sections: boolean } | null;
  preview: {
    rows: ImportRow[];
    create_count: number;
    update_count: number;
    valid_count: number;
    new_sections: string[];
  } | null;
  errors: ImportError[];
  result: { created: number; updated: number; has_error_report: boolean; has_credentials: boolean } | null;
  message: string | null;
  created_at: string;
}

export interface AuditLog {
  id: number;
  action: string;
  user: { id: number; id_number: string; full_name: string } | null;
  subject_type: string | null;
  subject_id: number | null;
  ip: string | null;
  user_agent: string | null;
  meta: Record<string, unknown> | null;
  created_at: string;
}
