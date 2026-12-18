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

// ---- Class space (Phase 2) ----

export type ActivityType = 'quiz' | 'assignment' | 'reading' | 'attendance';
export type ProgressStatus = 'not_started' | 'in_progress' | 'done' | 'late' | 'missed';

export interface Activity {
  id: number;
  course_id: number;
  type: ActivityType;
  title: string;
  visible_at: string | null;
  opens_at: string | null;
  due_at: string | null;
  time_limit_minutes: number | null;
  points: string | null;
  ref: { type: string; id: number } | null;
  my_status?: ProgressStatus;
  my_completed_at?: string | null;
  completed_count?: number;
}

export interface Attachment {
  id: number;
  kind: 'file' | 'link';
  name: string;
  url: string;
  mime: string | null;
  size: number | null;
}

export interface Post {
  id: number;
  course_id: number;
  type: 'announcement' | 'material';
  title: string;
  body: string | null;
  is_pinned: boolean;
  comments_enabled: boolean;
  publish_at: string | null;
  is_scheduled: boolean;
  author?: { id: number; full_name: string; role: Role };
  attachments?: Attachment[];
  comments_count?: number;
  activity?: Activity | null;
  created_at: string;
  updated_at: string;
  can: { update: boolean; comment: boolean };
}

export interface Comment {
  id: number;
  body: string;
  user: { id: number; full_name: string; role: Role };
  created_at: string;
  can: { delete: boolean };
}

export interface DashboardItem {
  id: number;
  type: ActivityType;
  title: string;
  course: { id: number; code: string; title: string };
  opens_at: string | null;
  due_at: string | null;
  time_limit_minutes: number | null;
  points: string | null;
  status: ProgressStatus;
  completed_at: string | null;
  seconds_remaining: number | null;
  ref: { type: string; id: number } | null;
  completed_count?: number;
  students_count?: number;
}

export type DashboardGroup = 'overdue' | 'due_soon' | 'upcoming' | 'completed';

export interface StudentDashboard {
  role: 'student';
  server_now: string;
  due_soon_hours: number;
  groups: Record<DashboardGroup, DashboardItem[]>;
  counts: Record<DashboardGroup, number>;
}

export interface StaffDashboard {
  role: 'teacher' | 'admin';
  server_now: string;
  courses: { id: number; code: string; title: string; students_count: number }[];
  activities: DashboardItem[];
}

export interface AppNotification {
  id: string;
  type: string;
  data: {
    kind: 'announcement' | 'material' | 'activity' | 'deadline';
    title: string;
    excerpt?: string;
    course_id: number;
    course_code: string;
    post_id?: number;
    activity_id?: number | null;
    due_at?: string | null;
    url: string;
  };
  read_at: string | null;
  created_at: string;
}

export type AttendanceStatus = 'present' | 'late' | 'absent' | 'excused';

export interface AttendanceRecord {
  id: number;
  user_id: number;
  status: AttendanceStatus;
  submitted_at: string | null;
  photo_url: string | null;
  photo_purged: boolean;
  ip?: string | null;
  user_agent?: string | null;
  override: { by: string | null; reason: string; at: string | null } | null;
}

export interface AttendanceSession {
  id: number;
  course_id: number;
  title: string;
  opens_at: string;
  closes_at: string;
  late_after: string | null;
  requires_code: boolean;
  code_rotates_minutes: number | null;
  state: 'upcoming' | 'open' | 'closed';
  finalized: boolean;
  activity_id: number | null;
  code?: { value: string; expires_at: string | null };
  counts?: { records: number; present: number; late: number; absent: number; excused: number };
  my_record?: AttendanceRecord | null;
  can: { manage: boolean; check_in: boolean };
}

export interface AttendanceRosterRow {
  student: { id: number; id_number: string; full_name: string };
  record: AttendanceRecord | null;
}

export interface AttendanceRoster {
  data: AttendanceRosterRow[];
  summary: { students: number; present: number; late: number; absent: number; excused: number; pending: number };
  server_now: string;
}

// ----- Question bank and quizzes -----

export type QuestionType = 'single' | 'true_false';

export interface QuestionOption { id: number; body: string; is_correct: boolean; position: number }

export interface Question {
  id: number;
  pool_id: number;
  type: QuestionType;
  body: string;
  points: string;
  difficulty: 'easy' | 'medium' | 'hard' | null;
  explanation: string | null;
  used: boolean;
  options: QuestionOption[];
}

export interface QuestionPool {
  id: number;
  course_id: number;
  name: string;
  description: string | null;
  tags: string[];
  questions_count?: number;
  questions?: Question[];
}

export interface AikenPreview {
  questions: { line: number; type: QuestionType; body: string; options: { body: string; is_correct: boolean }[] }[];
  errors: { line: number; message: string }[];
  can_import: boolean;
}

export type ReviewWhen = 'immediately' | 'after_close' | 'never';

export interface QuizRule { pool_id: number; pool_name?: string; pick_count: number; points_override: string | null; available?: number }

export interface Quiz {
  id: number;
  course_id: number;
  title: string;
  instructions: string | null;
  opens_at: string | null;
  closes_at: string | null;
  time_limit_minutes: number | null;
  max_attempts: number;
  scoring_method: 'highest' | 'last' | 'average';
  shuffle_questions: boolean;
  shuffle_options: boolean;
  camera_required: boolean;
  fullscreen_required: boolean;
  desktop_only: boolean;
  violation_policy: 'log_only' | 'warn' | 'auto_submit';
  violation_threshold: number | null;
  review_settings: { show_score: ReviewWhen; show_answers: ReviewWhen };
  disclosure_version: string;
  is_published: boolean;
  state: 'upcoming' | 'open' | 'closed';
  question_count: number;
  total_points?: number;
  rules?: QuizRule[];
  attempts_count?: number;
  my?: {
    attempts_used: number;
    attempts_allowed: number;
    in_progress_attempt_id: number | null;
    kept_score: number | null;
    attempts: { id: number; attempt_no: number; status: AttemptStatus; started_at: string; submitted_at: string | null;
      submit_type: SubmitType | null; score: string | null; max_score: string }[];
  };
  can: { manage: boolean; take: boolean };
}

export type AttemptStatus = 'in_progress' | 'submitted' | 'graded';
export type SubmitType = 'manual' | 'auto_timeout' | 'auto_violation' | 'teacher_forced';

export interface AttemptQuestionView {
  id: number;
  position: number;
  type: QuestionType;
  body: string;
  points: string;
  options: { id: number; body: string; is_correct?: boolean }[];
  answer: { option_id: number | null; client_seq: number } | null;
  result: { is_correct: boolean; points_awarded: string } | null;
  explanation: string | null;
  change_count: number | null;
}

export interface AttemptView {
  id: number;
  quiz: { id: number; course_id: number; title: string; instructions: string | null; time_limit_minutes: number | null;
    camera_required: boolean; fullscreen_required: boolean; violation_policy: string; violation_threshold: number | null };
  attempt_no: number;
  status: AttemptStatus;
  started_at: string;
  ends_at: string | null;
  submitted_at: string | null;
  submit_type: SubmitType | null;
  max_score: string;
  extra_time_seconds: number;
  violation_count: number;
  remaining_seconds: number | null;
  server_now: string;
  score: string | null;
  questions: AttemptQuestionView[];
  review?: { score_visible: boolean; answers_visible: boolean; show_score: ReviewWhen; show_answers: ReviewWhen };
  resumed?: boolean;
  // Staff view only
  student?: { id: number; id_number: string; full_name: string };
  device?: Record<string, string | null>;
  events?: { type: string; occurred_at: string; client_at: string | null; duration_ms: number | null; meta: unknown }[];
  honesty_accepted_at?: string | null;
}

export interface QuizAttemptsRow {
  student: { id: number; id_number: string; full_name: string };
  attempts_allowed: number;
  kept_score: number | null;
  attempts: { id: number; attempt_no: number; status: AttemptStatus; started_at: string; ends_at: string | null;
    submitted_at: string | null; submit_type: SubmitType | null; score: string | null; max_score: string; extra_time_seconds: number;
    violation_count: number }[];
}

export interface Disclosure {
  version: string;
  title: string;
  items: { data: string; purpose: string }[];
  statements: string[];
  dpo_contact: string;
  quiz: { camera_required: boolean; fullscreen_required: boolean; desktop_only: boolean; violation_policy: string; violation_threshold: number | null };
}

export interface IntegritySummary {
  time_taken_seconds: number | null;
  tab_leaves: number; away_seconds: number; fullscreen_exits: number; mouse_leaves: number;
  copy: number; cut: number; paste: number; contextmenu: number; printscreen: number; shortcuts: number;
  face_missing: number; face_missing_seconds: number; multiple_faces: number; multiple_faces_seconds: number;
  camera_off: number; camera_off_seconds: number; offline: number; offline_seconds: number;
  ip_changes: number; device_changes: number; violation_count: number;
}

export interface IntegrityReport {
  attempt: { id: number; attempt_no: number; status: AttemptStatus; started_at: string; ends_at: string | null;
    submitted_at: string | null; submit_type: SubmitType | null; score: string | null; max_score: string };
  student: { id: number; id_number: string; full_name: string };
  quiz: { id: number; title: string; violation_policy: Quiz['violation_policy']; violation_threshold: number | null;
    camera_required: boolean; fullscreen_required: boolean };
  summary: IntegritySummary;
  device: Record<string, string | null>;
  timeline: { type: string; occurred_at: string; client_at: string | null; duration_ms: number | null; meta: Record<string, unknown> | null }[];
  answer_changes: { question_position: number | null; question_id: number; choice: string | null; saved_at: string }[];
}

export interface ItemAnalysis {
  basis: 'first_graded_attempt';
  students: number;
  score: { mean: number; median: number; min: number; max: number; mean_percent: number } | null;
  items: {
    question_id: number; body: string | null; type: QuestionType | null; deleted: boolean;
    attempts: number; correct: number; difficulty: number | null; discrimination: number | null; unanswered: number;
    options: { id: number; body: string; is_correct: boolean; count: number }[];
  }[];
}
