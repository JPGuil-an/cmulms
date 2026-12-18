# Build Plan — CMU CISC LMS

Source of truth: [SPEC.md](../SPEC.md). Progress is tracked in [PROGRESS.md](PROGRESS.md); judgment calls in [DECISIONS.md](DECISIONS.md).

## Phase 1 — Foundation (done)
- [x] Scaffold `/backend` (Laravel 11, API only) and `/frontend` (React 18 + TS + Vite + Tailwind)
- [x] Docker Compose (nginx, php-fpm, mysql, redis, queue worker, scheduler, frontend), CI config, lint/format tooling
- [x] Migrations: users, terms, sections, courses, course_teachers, course_sections, enrollments, import_batches, audit_logs, consent_logs
- [x] Auth: login by ID number, logout, me, change-password
- [x] RateLimiter `id_number|ip`, 3 attempts, 15-minute lock, admin unlock
- [x] Forced password change middleware; `last_login_at`, throttled `last_activity_at`; audit logging
- [x] Roles and policies; admin user management
- [x] Courses CRUD, enrollment by user and by section code, roster with last login
- [x] CSV student import: preview, confirm, queued job, idempotent upsert, name parsing, error report CSV
- [x] Frontend: login, forced change password, layouts, route guards, course list, roster, CSV import wizard

## Phase 2 — Class space and student dashboard (done)
- [x] Posts (announcement/material), attachments, pinning, scheduled publish, comments toggle
- [x] Activities and activity_progress; notifications
- [x] `GET /me/dashboard` with `server_now` and Overdue / Due soon / Upcoming / Completed
- [x] Frontend stream, composer, dashboard with server-offset countdowns

## Phase 3 — Attendance
- [x] Sessions with open/close/late thresholds, optional (rotating) code
- [x] verify-code → short-lived single-use capture token
- [x] LiveCapture (getUserMedia + canvas, no file upload), server timestamp, status computation
- [x] Teacher roster with audited overrides, private storage + signed URLs, retention job

## Phase 4 — Quiz engine
- [x] Pools, questions, options; Aiken parser with line-numbered preview
- [x] Quizzes, pool rules, settings
- [x] Transactional start/resume with lock; randomized persisted layout; grade by option ID
- [x] Server timer, delayed force-submit job, scheduler sweep, grace window
- [x] Idempotent autosave, batched events, honesty-gated submit, auto-grading
- [x] Extra time, reopen, extra attempt (audited)

## Phase 5 — Exam integrity and exam frontend
- [ ] Disclosure, system check, ExamShell, CameraTile (local only), MediaPipe face events
- [ ] Hooks: useServerClock, useAutosave, useOfflineQueue, useFocusTracking, useClipboardGuard, useDeviceFingerprint, useFullscreen
- [ ] Server-enforced violation policy; IP/device change events
- [ ] Integrity report, item analysis, CSV export
- [ ] Guard test: no MediaRecorder / canvas upload in the exam feature

## Phase 6 — Gradebook, assignments, admin, hardening
- [ ] Assignments, submissions, late policy, grading
- [ ] Grade categories, gradebook, student grades, CSV export
- [ ] Admin screens: users, terms, sections, audit logs
- [ ] Security hardening, privacy notice, consent log, retention jobs, docs/PRIVACY.md
- [ ] Backups doc, k6 script + docs/LOAD_TEST.md, accessibility pass
