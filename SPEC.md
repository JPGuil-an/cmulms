# CMU CISC Learner Management System (LMS) — Full Build Specification

**Client:** Central Mindanao University, College of Information Sciences and Computing
**Faculty / Product Owner:** JP Guil-an
**Purpose:** A Moodle-like LMS with a strong, transparent exam-integrity module.

> This document has two parts.
> **Part A** is the complete specification (requirements, corrections, suggestions, data model, API, frontend).
> **Part B** is a ready-to-paste prompt for Claude Code that tells it how to build everything in phases.
> Claude Code can also read Part A directly: save this file in the repo root as `SPEC.md`.

---

# PART A — SPECIFICATION

## 0. Stack and Global Conventions

| Layer | Choice |
|---|---|
| Database | MySQL 8 |
| Backend | Laravel 11 (PHP 8.3), **API only. No Blade views.** |
| Frontend | React 18 + TypeScript (TSX) + Vite |
| Auth | Laravel Sanctum, SPA cookie auth (stateful) |
| Queue / cache / rate limit | Redis |
| Scheduler | Laravel scheduler (cron every minute) |
| Face detection (browser) | MediaPipe Tasks Vision (Face Detector), runs locally |
| Frontend libs | React Router, TanStack Query, Zustand (or Context), React Hook Form + Zod, Tailwind CSS |
| Testing | Pest/PHPUnit (backend), Vitest + React Testing Library (frontend), Playwright (E2E), k6 (load) |

**Conventions**
- Timezone: `Asia/Manila` in app config; store all timestamps in UTC; the API returns ISO-8601 with offset.
- API prefix `/api/v1`, JSON only, consistent error envelope: `{ "message": "...", "errors": { field: [..] } }`.
- Use Form Requests for validation, Policies for authorization, API Resources for output.
- Use ULIDs or auto-increment bigints (pick one and stay consistent); the ID number (student/faculty number) is a unique business key, not the primary key.
- The **server clock is the only source of truth** for time (timers, attendance, deadlines).
- Never trust the client for grading, timing, or access control.
- Roles: `admin`, `teacher`, `student` (single role per user is enough for v1).

---

## 1. Security Features

1. Login with **ID number + password**.
2. **Limit to 3 consecutive invalid attempts.** Use Laravel `RateLimiter` keyed on `id_number|ip`. After the 3rd failure, lock for 15 minutes (configurable). Return a generic message plus remaining attempts or lockout time. Admin can unlock early.
3. Imported students receive a default password and are forced to change it on first login (`must_change_password` flag; API blocks everything except change-password until done).
4. Passwords hashed with Laravel's default hasher; minimum length 8.
5. Every API route is protected by **Policies** (role plus enrollment/ownership check). Hiding menu items in React is never the security boundary.
6. **Audit log** for: login success/failure, lockouts, password changes, imports, grade changes, attempt reopen/extra time, exports, role changes.
7. Configure trusted proxies so the real client IP is logged.
8. CORS limited to the frontend origin; CSRF cookie flow for Sanctum SPA; secure and httpOnly cookies in production.
9. Optional: 2FA (TOTP) for teachers and admins.
10. Security headers (CSP, X-Frame-Options, Referrer-Policy) on the frontend host.

---

## 2. Student Role Functionalities

- Can only view subjects (courses) they are **enrolled/tagged** in, enforced server-side.
- **Dashboard of to-dos**: exams/quizzes, readings, assignments, attendance sessions. Grouped as **Overdue / Due soon / Upcoming / Completed**, each with a progress state (`not_started`, `in_progress`, `done`).
- Each task shows its **time limit** and **days / hours remaining**, computed from server time (the frontend gets `server_now` and the `due_at` and computes the countdown from the offset).
- Can **change own password**.
- Can view own grades and, depending on the teacher's review settings, exam results after the exam.
- **In-app notifications** for new announcements, new activities, and upcoming deadlines.
- Mobile-friendly layout (many students will use phones). Note: exams may be restricted to desktop browsers by teacher setting.

---

## 3. Teacher Role Functionalities

### 3.1 Student and subject management
- **Batch import students via CSV** with columns `full_name, id_number, section_code`.
  - Flow: upload → **validate and preview** → confirm → queued import job → **error report** (downloadable CSV).
  - Handle both `Juan Dela Cruz` and `Dela Cruz, Juan`; store `first_name`, `last_name`, and `full_name`.
  - **Idempotent**: re-uploading updates existing students (matched on `id_number`) instead of duplicating.
  - Rejects: duplicate IDs in file, unknown section code (option to auto-create sections), blank fields, malformed rows.
  - New accounts get a default password (configurable pattern or random, shown once in the report) and `must_change_password = true`.
- **Add subjects** (courses) with code, title, term/school year.
- **Tag students** to a subject individually or **in bulk by section code** (course ↔ section ↔ enrollment).

### 3.2 Class space
- Post **materials and announcements** to a class with attachments (files/links), **pinning**, optional **scheduled publish**, and toggleable **comments**.
- A dedicated **Posts / Announcements** section per class (stream view, newest first, pinned on top).
- Materials can be marked "to read" and become a student to-do with a due date; students mark it done.

### 3.3 Attendance
- Teacher creates an **attendance session** in a subject with: title, `opens_at`, `closes_at`, `late_after` threshold.
- **Optional access code**: teacher toggles `requires_code`. When on, a short code (6 chars, optionally rotating every N minutes) is generated. The student must enter it **before** the capture screen appears. Validation is server-side only.
- Student captures a **live photo from the front camera** (`getUserMedia` + canvas). **No file/gallery upload.** Capture must be bound to the session (single-use signed token issued by the server after the code check).
- The server records **submission date and time** (server clock), IP, and user agent. Status auto-computed: `present`, `late`, `absent`.
- Teacher sees a roster view: photo thumbnail, time, status, IP; can override status with a reason (audited).
- Photos have a **retention period** (default one semester, scheduled cleanup job) and are covered by the privacy notice. Store photos on private storage; serve through authorized, signed URLs only.

### 3.4 Monitoring
- Class list shows each student's **last login** (`last_login_at`) and **last activity** (`last_activity_at`, updated by throttled middleware).

---

## 4. Exams and Quizzes

### 4.1 Setup (teacher)
- **Question pools**: a quiz references one or more pools with a rule "pick N from pool X" (e.g. 10 from Pool A + 5 from Pool B). Each attempt draws randomly.
- Question types v1: multiple choice (single answer), true/false. v2: multiple answer, short answer, essay (manual grading with rubric).
- **Import questions from `.txt` in Aiken format**:
  ```
  What does SQL stand for?
  A. Structured Query Language
  B. Simple Question Language
  C. Standard Query Logic
  D. Sequential Query Link
  ANSWER: A
  ```
  Parser rules: blank line separates questions; 2 to 10 options; `ANSWER:` letter must match an option; show a **preview with line-numbered errors** before saving; imported into a chosen pool; UTF-8 and CRLF tolerant.
- Settings per quiz: time limit, open/close window, **max attempts**, scoring method for multiple attempts (highest/last/average), review options (when and what students can see), device policy (desktop only), camera required (on/off), **violation policy** (`log_only`, `warn`, `auto_submit_after_N`), fullscreen required (on/off), disclosure version.

### 4.2 Before starting (student)
1. **Disclosure screen** with an **"I Agree"** button. It must list each piece of data collected and its purpose:
   - IP address (security/audit), user agent, OS/browser and device fingerprint (detect device switching), submission date/time (grading/audit), tab/focus/fullscreen events (integrity review), camera-based events such as "no face / multiple faces" (integrity review).
   - It must also state: **the camera video is shown to the student and processed on their own device only; it is NOT uploaded or stored on the server.** Only event logs with timestamps are sent.
   - Also state: copy/paste and screenshot deterrents are active; who can see the logs; retention period; contact of the university Data Protection Officer.
2. Store `disclosure_version` and `disclosure_accepted_at` on the attempt. Server refuses to start without acceptance.
3. **System check**: camera permission, browser support, connectivity.

### 4.3 Camera (always on, visible, local only)
- The camera is **always on** while the exam is running.
- A **visible tile** (fixed corner, e.g. bottom-right) shows the student's **front-facing live video** so they can always see themselves. It cannot be hidden during the exam.
- The video stream is attached to a local `<video>` element only. **No frames, snapshots, or recordings are uploaded or stored.** No `MediaRecorder`, no canvas-to-server.
- In-browser face detection (MediaPipe) runs locally every ~1 s. Only **events** are sent: `face_missing`, `multiple_faces`, `camera_off`, `camera_restored`, each with timestamp and duration. No images.
- If the camera track ends or permission is revoked: show a blocking overlay ("Camera required to continue"), log `camera_off`; the timer **keeps running**.
- Optional (default OFF, must be disclosed if enabled): snapshot on flagged events with strict retention. Not part of v1.

### 4.4 During the exam
- **Copy, cut, paste, right-click, text selection and drag are disabled** inside the exam view; `PrintScreen` and common shortcuts (Ctrl+C/V/X/P/S/U, F12, Ctrl+Shift+I) are intercepted and **logged**. Be honest in the UI and docs: this is a **deterrent**, as web pages cannot block OS-level screenshots or a phone camera. Recommend optional **Safe Exam Browser** integration (as Moodle supports) for high-stakes exams.
- **Timer is server-controlled**: attempt stores `started_at` and `ends_at`. The on-screen countdown is cosmetic and resynced from the server on every autosave response.
- **Autosave**: every answer change is sent to the server (debounced ~500 ms). Closing the tab does not stop the timer; reopening **resumes the same attempt** with the server's remaining time.
- **Randomization**: on attempt start, the server draws questions from pools and **persists** question order and each question's option order (`attempt_questions`). A refresh shows identical layout. Choices are shuffled per student (one student's A may be another's C). Grading always uses **option IDs**, never letters.
- **Tab/focus tracking**: log `visibilitychange`, `window blur/focus`, mouse leaving the window, and fullscreen exit as `attempt_events` with timestamp and duration away. Counted per attempt. Apply the quiz violation policy (log only / warn / auto-submit after N). Show a warning modal on violation when policy is `warn`.
- **Offline resilience** (Mindanao connectivity): buffer answers in IndexedDB/localStorage, retry with backoff, show an "Offline, answers will sync" banner. The server still enforces `ends_at` on arrival.
- **Device/IP**: capture IP, user agent, OS/browser, and a device fingerprint at start and at submit; flag mid-attempt changes (`ip_changed`, `device_changed`). **MAC address is not recorded** (browsers cannot access it); this is documented in the disclosure.

### 4.5 Submission
- A **confirmation checkbox with an honesty statement** must be ticked before the Submit button is enabled; the server also requires `honesty_accepted = true` on manual submit.
- **Auto-submit when the timer ends**, finished or not. Implementation: at attempt start, dispatch a **delayed queue job** at `ends_at` that force-submits; a **scheduler sweep every minute** submits any overdue `in_progress` attempts as a backup. Any answer sent after `ends_at` (plus a small grace of a few seconds for network latency, configurable) is rejected.
- Record the **submission date and time** (server clock) and submission type (`manual`, `auto_timeout`, `auto_violation`, `teacher_forced`).
- Auto-grade objective questions on submit; manual items stay `needs_grading`.

### 4.6 Attempt limits
- If `max_attempts = 3`, the student can **start** at most 3 attempts. Refreshing or reopening an in-progress attempt **does not consume** an attempt; only creating a new attempt does.
- Teacher can **grant extra time**, **reopen** an attempt, or **grant an extra attempt** (all audited with reason).

### 4.7 Teacher reports
- Per-attempt **integrity report**: tab leaves (count and total seconds), copy/paste/PrintScreen attempts, IP/device changes, face events, camera-off time, time to complete, answer-change timeline. Clear wording that these are **flags for review, not proof of cheating** (OS popups and notifications also trigger blur).
- Per-quiz **item analysis**: difficulty index, discrimination, most-missed questions, answer distribution.
- Export results and integrity summary to CSV.

---

## 5. Suggested Additions and Improvements

**High priority (include in v1)**
- **Admin role**: user management, unlock accounts, terms/school years, sections, system settings, audit log viewer.
- **Gradebook**: weighted categories, student grade view, CSV export.
- **Assignments** with file submission, deadlines, late policy, teacher grading and feedback.
- **Review settings** for quizzes (when students can see answers and scores).
- **Notifications**: in-app first; email reminders optional (queue-based).
- **Privacy**: privacy notice and consent log aligned with **RA 10173 (Data Privacy Act)**; review by the university's Data Protection Officer before launch; data retention jobs.
- **Backups**: nightly DB dump and storage backup with a tested restore procedure.

**Medium priority (v1.1)**
- Essay/short-answer questions with rubrics and manual grading.
- Question bank reuse across semesters with tags and difficulty.
- Question-level and attempt-level teacher comments.
- Course archive and duplicate-course (copy materials and pools to a new term).
- Calendar view of deadlines (student and teacher).
- Bulk actions: extend deadline for a section, message a section.
- Safe Exam Browser support (config file download, header check).
- Dark mode and accessibility pass (WCAG AA: keyboard, contrast, ARIA).

**Later**
- Plagiarism similarity check for assignments; discussion forums; SMS reminders; PWA with offline reading; LTI integration; analytics dashboards (engagement, late submissions, at-risk students).

---

## 6. Data Model (MySQL)

All tables have `id`, `created_at`, `updated_at`; soft deletes where noted (SD).

**Identity and org**
- `users`: id_number (unique), first_name, last_name, full_name, email (nullable), password, role (`admin|teacher|student`), must_change_password, last_login_at, last_activity_at, is_active, locked_until (nullable). SD.
- `terms`: name, school_year, semester, starts_on, ends_on, is_current.
- `sections`: code (unique per term), name, term_id.
- `courses`: code, title, description, term_id, teacher_id (owner), is_archived. SD.
- `course_teachers`: course_id, user_id (co-teachers).
- `course_sections`: course_id, section_id.
- `enrollments`: course_id, user_id, section_id (nullable), status (`active|dropped`); unique(course_id, user_id).
- `import_batches`: type, user_id, filename, status, total_rows, success_rows, error_rows, error_report_path, summary JSON.

**Class space**
- `posts`: course_id, author_id, type (`announcement|material`), title, body, is_pinned, publish_at, comments_enabled, activity_id (nullable). SD.
- `post_attachments`: post_id, disk, path, original_name, mime, size.
- `post_comments`: post_id, user_id, body. SD.
- `notifications`: use Laravel's notifications table plus `read_at`.

**Activities and progress**
- `activities`: course_id, type (`quiz|assignment|reading|attendance`), title, opens_at, due_at, time_limit_minutes (nullable), ref_type, ref_id (polymorphic to quiz/assignment/post/attendance session), points.
- `activity_progress`: activity_id, user_id, status (`not_started|in_progress|done|late|missed`), started_at, completed_at; unique(activity_id, user_id).

**Attendance**
- `attendance_sessions`: course_id, created_by, title, opens_at, closes_at, late_after, requires_code (bool), code (hashed or encrypted), code_rotates_minutes (nullable).
- `attendance_records`: session_id, user_id, photo_path, submitted_at (server), status, ip, user_agent, override_by (nullable), override_reason (nullable); unique(session_id, user_id).

**Assessment**
- `question_pools`: course_id (or owner_id for a personal bank), name, tags JSON.
- `questions`: pool_id, type, body, points, difficulty, explanation (nullable). SD.
- `question_options`: question_id, body, is_correct, position.
- `quizzes`: course_id, title, instructions, opens_at, closes_at, time_limit_minutes, max_attempts, scoring_method, camera_required, fullscreen_required, desktop_only, violation_policy, violation_threshold, review_settings JSON, disclosure_version, is_published.
- `quiz_pool_rules`: quiz_id, pool_id, pick_count, points_override (nullable).
- `attempts`: quiz_id, user_id, attempt_no, status (`in_progress|submitted|graded`), started_at, ends_at, submitted_at, submit_type, score, max_score, disclosure_version, disclosure_accepted_at, honesty_accepted_at, start_ip, submit_ip, start_user_agent, submit_user_agent, start_fingerprint, submit_fingerprint, extra_time_seconds; unique(quiz_id, user_id, attempt_no).
- `attempt_questions`: attempt_id, question_id, position, option_order JSON (ordered option IDs), points.
- `attempt_answers`: attempt_id, question_id, option_id(s)/text, answered_at, is_correct, points_awarded; unique(attempt_id, question_id).
- `attempt_events`: attempt_id, type (`tab_hidden|tab_visible|blur|focus|fullscreen_exit|copy|paste|cut|contextmenu|printscreen|shortcut|face_missing|multiple_faces|camera_off|camera_restored|ip_changed|device_changed|offline|online`), occurred_at (server), client_at, duration_ms, meta JSON.

**Assignments and grades**
- `assignments`: course_id, title, instructions, due_at, late_policy JSON, max_points, allow_resubmit.
- `submissions`: assignment_id, user_id, submitted_at, is_late, score, feedback; `submission_files`.
- `grade_categories`: course_id, name, weight.
- `grade_items`: course_id, category_id, source_type, source_id, max_points.
- `grades`: grade_item_id, user_id, score, overridden_by (nullable).

**System**
- `audit_logs`: user_id (nullable), action, subject_type, subject_id, ip, user_agent, meta JSON, created_at.
- `consent_logs`: user_id, document_type, version, accepted_at, ip.

**Indexes**: `attempts(quiz_id, user_id)`, `attempts(status, ends_at)`, `attempt_events(attempt_id, occurred_at)`, `attempt_answers(attempt_id)`, `enrollments(user_id, status)`, `activity_progress(user_id, status)`, `users(id_number)`, `audit_logs(action, created_at)`.

---

## 7. API Outline (`/api/v1`)

**Auth**: `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/change-password`
**Admin**: `GET/POST/PATCH /admin/users`, `POST /admin/users/{id}/unlock`, `GET /admin/audit-logs`, `CRUD /admin/terms`, `CRUD /admin/sections`
**Courses**: `GET/POST /courses`, `GET/PATCH/DELETE /courses/{id}`, `POST /courses/{id}/enroll` (by user or section code), `DELETE /courses/{id}/enrollments/{userId}`, `GET /courses/{id}/roster` (with last_login_at)
**Imports**: `POST /imports/students/preview`, `POST /imports/students/{batch}/confirm`, `GET /imports/{batch}`, `GET /imports/{batch}/errors.csv`
**Class space**: `GET/POST /courses/{id}/posts`, `PATCH/DELETE /posts/{id}`, `POST /posts/{id}/attachments`, `GET/POST /posts/{id}/comments`
**Student dashboard**: `GET /me/dashboard` (returns `server_now` and grouped activities), `POST /activities/{id}/progress`
**Attendance**: `POST /courses/{id}/attendance-sessions`, `PATCH /attendance-sessions/{id}`, `POST /attendance-sessions/{id}/verify-code` (returns short-lived capture token), `POST /attendance-sessions/{id}/submit` (multipart, base64 or blob from canvas, with token), `GET /attendance-sessions/{id}/records`, `PATCH /attendance-records/{id}`
**Question bank**: `CRUD /pools`, `CRUD /pools/{id}/questions`, `POST /pools/{id}/import-aiken/preview`, `POST /pools/{id}/import-aiken/confirm`
**Quizzes (teacher)**: `CRUD /courses/{id}/quizzes`, `PUT /quizzes/{id}/pool-rules`, `GET /quizzes/{id}/attempts`, `GET /attempts/{id}/report`, `POST /attempts/{id}/extra-time`, `POST /attempts/{id}/reopen`, `POST /quizzes/{id}/extra-attempt`, `GET /quizzes/{id}/item-analysis`, `GET /quizzes/{id}/export.csv`
**Exam (student)**: `GET /quizzes/{id}/disclosure`, `POST /quizzes/{id}/attempts` (start or resume; requires `disclosure_accepted`; body includes fingerprint), `GET /attempts/{id}` (state, questions with persisted option order, saved answers, `ends_at`, `server_now`), `PUT /attempts/{id}/answers/{questionId}`, `POST /attempts/{id}/events` (batched), `POST /attempts/{id}/submit` (requires `honesty_accepted`)
**Assignments, grades**: standard CRUD plus `GET /courses/{id}/gradebook`, `GET /courses/{id}/gradebook/export.csv`, `GET /me/grades`
**Notifications**: `GET /me/notifications`, `POST /me/notifications/{id}/read`

Rate limits: login (3 per id+ip, 15 min lock); general API 120 req/min/user; answer autosave and events endpoints get a higher, separate limit.

---

## 8. Frontend Structure (React + TSX)

```
frontend/src/
  app/            router, providers, query client, route guards (RequireAuth, RequireRole)
  api/            typed axios client, one module per resource, zod schemas / TS types
  features/
    auth/         LoginPage, ChangePasswordPage (forced), lockout UI
    dashboard/    StudentDashboard (Overdue / Due soon / Upcoming), TeacherDashboard
    courses/      CourseList, CourseHome, Roster (last login), EnrollDialog
    imports/      CsvImportWizard (upload → preview → confirm → report)
    posts/        Stream, PostComposer, AttachmentList, Comments
    attendance/   SessionManager, CodeGate, LiveCapture (getUserMedia), Roster
    questionBank/ PoolList, QuestionEditor, AikenImport (preview with errors)
    quizzes/      QuizSettings, PoolRules, AttemptsTable, IntegrityReport, ItemAnalysis
    exam/         DisclosureScreen, SystemCheck, ExamShell, QuestionView, Timer,
                  CameraTile, OfflineBanner, SubmitDialog (honesty checkbox), ViolationModal
    grades/       Gradebook, MyGrades
    admin/        Users, Terms, Sections, AuditLogs
  hooks/          useServerClock, useAutosave, useFocusTracking, useClipboardGuard,
                  useCameraFaceEvents, useOfflineQueue, useFullscreen, useDeviceFingerprint
  components/     shared UI (Button, Modal, DataTable, Countdown, EmptyState, Toasts)
  lib/            fingerprint.ts, idb-queue.ts, time.ts
```

**Exam UI requirements**
- `useServerClock`: compute offset from `server_now`; countdown uses `ends_at - (Date.now() + offset)`; resync on each autosave response.
- `CameraTile`: fixed, always visible, mirrored preview, small status dot (green = face OK); cannot be dismissed; `video` element only, no canvas export, no upload paths in the code.
- `useFocusTracking`: batch events and POST every few seconds; use `navigator.sendBeacon` on `pagehide`.
- `useClipboardGuard`: preventDefault on copy/cut/paste/contextmenu/dragstart/selectstart; keydown interception; log each.
- `useOfflineQueue`: IndexedDB queue of answers/events; flush on `online` and on a timer; idempotent server endpoints (client-generated `client_seq`).
- Accessible: keyboard navigation between questions, visible focus, announce time warnings (5 min, 1 min) with `aria-live`.

---

## 9. Non-functional Requirements

- **Concurrency**: tested for at least 300 simultaneous exam takers (k6): autosave p95 < 300 ms. Use Redis for queue and cache; Laravel Octane optional.
- **Reliability**: idempotent autosave, transactional attempt creation (enforce `max_attempts` with a DB lock/unique key), queue retry with backoff, failed-job monitoring.
- **Observability**: structured logs, error tracking (Sentry optional), health endpoint.
- **Privacy**: minimize data, document retention (attendance photos: one semester; attempt events: configurable), privacy notice and DPO sign-off, access limited to the course teacher and admins.
- **Deployment**: Docker Compose (nginx, php-fpm, mysql, redis, queue worker, scheduler, node build), `.env.example`, CI (lint, tests).
- **Seeders**: 1 admin, 2 teachers, 3 sections, 60 students, 2 courses, sample pools (including an Aiken sample file), 1 sample quiz.

---

## 10. Acceptance Criteria (Definition of Done)

1. A student with 3 wrong logins is locked out for 15 minutes; an admin can unlock.
2. A student cannot access a course they are not enrolled in, even by calling the API directly (403/404 tested).
3. Teacher CSV import of 500 rows with 10 bad rows imports 490, produces an error report, and a re-upload creates no duplicates.
4. Attendance with code required: capture screen is unreachable without the correct code; the record time is the server time.
5. Starting a quiz without accepting the disclosure is rejected by the server.
6. Two students on the same quiz get different question selections and different option orders; refreshing keeps the same layout.
7. Closing the browser mid-exam and returning shows the saved answers and the correct reduced remaining time.
8. When the timer ends with the browser closed, the attempt is auto-submitted and graded by the queue job (or the scheduler sweep) within 60 seconds.
9. With `max_attempts = 3`, a fourth start is rejected; refreshes do not consume attempts.
10. Tab switches, fullscreen exits, copy/paste attempts, face-missing events, and IP/device changes appear in the integrity report with timestamps.
11. Camera tile is always visible during the exam; network inspection confirms **no video or image data** is sent to the server.
12. Manual submit is rejected server-side without `honesty_accepted`.
13. Aiken import with an invalid answer letter shows a line-numbered error and saves nothing until fixed.

---

# PART B — PROMPT FOR CLAUDE CODE

Copy everything inside the block below into Claude Code, in an empty repository that contains this file as `SPEC.md`.

````text
You are building the "CMU CISC Learner Management System (LMS)" end to end.
The full specification is in ./SPEC.md (Part A). Read it completely before writing any code, and treat it as the source of truth. If anything is ambiguous, choose the most reasonable option, note it in docs/DECISIONS.md, and continue without waiting for me.

STACK (non-negotiable)
- Backend: Laravel 11, PHP 8.3, API ONLY (no Blade views), MySQL 8, Redis (queue, cache, rate limiting), Laravel Sanctum SPA cookie auth.
- Frontend: React 18 + TypeScript (TSX) + Vite, Tailwind, React Router, TanStack Query, React Hook Form + Zod.
- Monorepo layout: /backend (Laravel), /frontend (React), /docs, docker-compose.yml at the root.
- Timezone Asia/Manila in config, UTC in the database. The server clock is the only time source.

HOW TO WORK
1. First, create docs/PLAN.md with the phased task list below, then begin immediately.
2. Work phase by phase. At the end of each phase: run the full test suite and linters, fix failures, commit with a clear message, and update docs/PROGRESS.md (what is done, what is next, known gaps).
3. Write tests as you go: Pest feature tests for every endpoint and policy; Vitest for hooks and critical components; Playwright for the main student and teacher flows.
4. Use Form Requests, Policies, API Resources, Services/Actions for business logic, and database transactions where noted. Keep controllers thin.
5. Never trust the client for time, grading, attempt counts, or access control. Authorization is always enforced server-side by Policies (role plus enrollment/ownership).
6. Provide .env.example files, database seeders (see SPEC section 9), a README with setup instructions, and Docker Compose (nginx, php-fpm, mysql, redis, queue worker, scheduler, frontend).
7. Do not stop to ask me questions unless you are blocked by something that cannot be decided from SPEC.md. Do not skip phases.

PHASES
Phase 1 — Foundation
- Scaffold both apps, Docker, CI config, lint/format tooling.
- Migrations for users, terms, sections, courses, course_sections, enrollments, import_batches, audit_logs, consent_logs.
- Auth: login by ID number, logout, me, change-password; RateLimiter keyed on id_number|ip with a 3-attempt limit and a 15-minute lock; admin unlock; forced password change on first login (middleware); last_login_at and throttled last_activity_at; audit logging.
- Roles and policies; admin user management.
- Courses CRUD, enrollment by user and by section code, roster with last login.
- CSV student import: upload, validate and preview, confirm, queued job, idempotent upsert by id_number, name parsing for both "First Last" and "Last, First", downloadable error report.
- Frontend: login, forced change password, layouts, route guards, course list, roster, CSV import wizard.

Phase 2 — Class space and student dashboard
- Posts (announcement/material) with attachments, pinning, scheduled publish, comments toggle; activities and activity_progress; notifications.
- Student dashboard endpoint returning server_now and activities grouped Overdue / Due soon / Upcoming / Completed with time remaining; frontend dashboard with countdowns based on a server clock offset.

Phase 3 — Attendance
- Sessions with open/close/late thresholds, optional access code (optionally rotating), server-side code verification issuing a short-lived single-use capture token.
- Student LiveCapture screen using getUserMedia and canvas (no file upload), server-side timestamp, IP, user agent, status computation, teacher roster with overrides (audited), private photo storage with signed URLs, retention cleanup scheduled job.

Phase 4 — Quiz engine
- Question pools, questions, options; Aiken .txt parser with a preview that reports line-numbered errors and saves nothing on error; unit tests with many edge cases (CRLF, missing answer, bad letter, too few options).
- Quizzes with pool rules (pick N from pool X), settings (time limit, window, max attempts, scoring method, review settings, violation policy, camera/fullscreen/desktop flags, disclosure version).
- Attempt start/resume inside a DB transaction with a lock so max_attempts can never be exceeded; refresh/reopen resumes the in-progress attempt and never consumes an attempt.
- On start: draw random questions from pools, persist question order and each question's shuffled option order in attempt_questions; grade by option ID only.
- Server-controlled timer: started_at and ends_at; dispatch a delayed queue job at ends_at to force-submit; add a scheduler sweep every minute as a backup; reject answers after ends_at plus a configurable grace.
- Idempotent autosave endpoint (use a client sequence number), batched events endpoint, manual submit requiring honesty_accepted=true, auto-grading of objective items, submit_type recorded.
- Teacher tools: extra time, reopen attempt, extra attempt (all audited with a reason).

Phase 5 — Exam integrity and frontend exam experience
- Disclosure screen listing every data item collected and its purpose, with the explicit statement that camera video stays on the student's device and is never uploaded; store disclosure_version and accepted_at; server refuses to start without acceptance.
- System check screen (camera permission, browser support, connectivity).
- ExamShell with: server-clock countdown, always-visible non-dismissible CameraTile (a mirrored live <video> preview, local only), MediaPipe Face Detector running locally that sends ONLY events (face_missing, multiple_faces, camera_off, camera_restored) with timestamps and durations. There must be NO code path that uploads, records, or exports camera frames; add a test or lint rule that fails if MediaRecorder or canvas-to-blob upload is used in the exam feature.
- Hooks: useServerClock, useAutosave (debounced), useOfflineQueue (IndexedDB, retry with backoff, offline banner), useFocusTracking (visibilitychange, blur/focus, mouse leaving, fullscreen exit; sendBeacon on pagehide), useClipboardGuard (copy/cut/paste/contextmenu/selectstart/dragstart blocked and logged; PrintScreen and common shortcuts logged), useDeviceFingerprint, useFullscreen.
- Violation policy handling (log only, warn modal, auto-submit after N) enforced on the server.
- IP, user agent and fingerprint captured at start and submit, with ip_changed/device_changed events. Do not attempt to collect MAC addresses; the disclosure states why.
- Submit dialog with the honesty checkbox; the Submit button is disabled until ticked, and the server enforces it too.
- Teacher reports: per-attempt integrity report with counts and timelines, worded as "flags for review, not proof"; quiz item analysis; CSV export.

Phase 6 — Gradebook, assignments, admin, hardening
- Assignments with file submission, late policy, grading and feedback; grade categories with weights, gradebook, student grade view, CSV export.
- Admin screens: users, terms, sections, audit log viewer.
- Security hardening: CORS, secure cookies, security headers, trusted proxies, throttling on all endpoints, upload validation, signed URLs for private files.
- Privacy: privacy notice page, consent log, retention jobs, docs/PRIVACY.md describing data collected, purposes, retention, and a checklist for the university Data Protection Officer (RA 10173).
- Backups: documented nightly DB dump and storage backup plus restore steps.
- k6 load test script simulating 300 concurrent exam takers (start, autosave, events, submit); record results in docs/LOAD_TEST.md and fix bottlenecks.
- Accessibility pass (keyboard navigation, focus states, aria-live time warnings) and mobile-responsive layouts (exam may be limited to desktop by quiz setting).

DEFINITION OF DONE
All 13 acceptance criteria in SPEC.md section 10 pass, demonstrated by automated tests (Pest, Vitest, Playwright). The app runs with `docker compose up`, the seeders create demo data, and the README explains setup, test commands, and deployment.

IMPORTANT HONESTY CONSTRAINTS (do not violate)
- The camera is always on and clearly visible to the student; there is no hidden or covert monitoring anywhere in the code or UI.
- Camera footage is never uploaded or stored; only timestamped events are sent.
- Copy/paste/screenshot blocking is a deterrent only; say so in the UI help text and docs. Mention optional Safe Exam Browser support as a future integration.
- Never claim to record MAC addresses.

Begin now with Phase 1.
````

---

## Notes for the Product Owner

- The two changes from your original brief are: (1) the camera is **visible** to the student (as you requested in the last revision), which also keeps the exam consistent with the disclosure and the Data Privacy Act; (2) the MAC address is replaced with IP, user agent, and device fingerprint, because browsers cannot read MAC addresses.
- Before the first real exam, have the DPO approve the disclosure text, and run a pilot with one section on the actual campus network.
