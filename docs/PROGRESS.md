# Progress

## Phase 1 — Foundation: done (2026-12-18)

**Backend** (`/backend`, Laravel 11 API only)
- Migrations: users, terms, sections, section_students, courses, course_teachers, course_sections, enrollments, import_batches, audit_logs, consent_logs.
- Auth: `POST /auth/login` (ID number + password), logout, me (returns `server_now`), change-password. Sanctum SPA cookie auth.
- Lockout: 3 failures per `id_number|ip` → 15-minute lock, also stamped on `users.locked_until`; generic message + `attempts_remaining`; HTTP 423 when locked; admin unlock clears both.
- Forced password change middleware (only me/logout/change-password allowed); `last_login_at`; throttled `last_activity_at`.
- Policies: CoursePolicy (admin / owner / co-teacher / enrolled student), ImportBatchPolicy, UserPolicy; `role:` middleware for admin/teacher routes.
- Audit log: login success/failure/lockout, logout, password change/reset, user create/update/role change/unlock, course create/update/delete/enroll/unenroll, import confirm/complete, exports.
- Courses CRUD, co-teachers, enroll by user ID / ID number / section code, drop, roster with last login/activity.
- CSV student import: preview (validation, line-numbered errors, create vs update), confirm → queued job, idempotent upsert on `id_number`, "First Last" and "Last, First" parsing incl. particles (Dela, de los, San) and suffixes, optional auto-create sections, optional enroll into a course, error-report CSV, one-time encrypted default-password download, CSV formula-injection guard.
- Admin: users (list/filter/create/update/reset password/disable/unlock), terms (single current), sections, audit-log viewer. Health endpoint `GET /api/v1/health`.
- Seeder: 1 admin, 2 teachers, 3 sections, 60 students, 2 courses (all password `password123`).

**Frontend** (`/frontend`, React 18 + TS + Vite + Tailwind + TanStack Query + RHF/Zod)
- Login with remaining-attempts and lockout messages, forced change-password, role-aware layout (mobile menu, skip link), route guards.
- Dashboard (course list; to-dos arrive in Phase 2), course list/create/edit, course home with tabs, roster with search/section filter/last login, enroll dialog (by section or ID numbers), drop.
- CSV import wizard: upload → review (stats, rejected rows, valid rows) → report (polls job; error report; one-time password download).
- Admin: users, terms & sections, audit log.
- Server clock offset store (`lib/serverClock.ts`, `useServerClock`) used for relative times.

**Tests**
- Pest: 51 tests / 209 assertions (auth + lockout + unlock [AC 1], course access 403 [AC 2], 500-row import with 10 bad rows + re-upload no duplicates [AC 3], enrollment, admin, name parser).
- Vitest: 12 tests (time helpers, server clock, login page messages, guards).
- Manually verified in a browser against XAMPP MariaDB: login, roster, CSV import through the database queue worker.

**Infra**: `docker-compose.yml` (nginx+SPA, php-fpm, queue, scheduler, MySQL 8.4, Redis), `.github/workflows/ci.yml`, `.env.example` files.

### Known gaps / not verified
- Docker Compose has **not been run** (Docker is not installed on the dev machine).
- Laravel 11 security advisories — see DECISIONS #14.
- No Playwright E2E yet (planned with the exam flows in Phase 5).
- 2FA (optional in SPEC) not started.

## Phase 2 — Class space and student dashboard: done (2026-12-18)

**Backend**
- Migrations: activities, activity_progress, posts, post_attachments, post_comments, notifications.
- Posts: `GET/POST /courses/{id}/posts`, `GET/PATCH/DELETE /posts/{id}`. Announcements and materials, pinning (pinned first, then newest), scheduled publish (hidden from students until `publish_at`), comments on/off. Teachers and co-teachers manage; enrolled students read. Audited.
- Attachments: `POST /posts/{id}/attachments` (file up to 25 MB from an allowlist, or an http(s) link), authorized download, delete.
- Comments: list, add (throttled 20/min), delete (author or course teacher).
- Materials marked "to read" create a `reading` activity with a due date and optional points; edits keep it in sync; removing "to read" or deleting the post removes it.
- `GET /courses/{id}/activities` (students: their status; teachers: completion counts), `POST /activities/{id}/progress` (readings only; the server decides `late`).
- `GET /me/dashboard`: students get `server_now` and Overdue / Due soon / Upcoming / Completed with `seconds_remaining`; teachers and admins get their courses and activities with completion counts.
- Notifications: new announcement, material or reading; scheduled posts when they publish; deadline reminders. `GET /me/notifications`, `POST /me/notifications/{id}/read`, `POST /me/notifications/read-all`.
- Scheduler: `lms:publish-scheduled-posts` (every minute), `lms:deadline-reminders` (every 5 minutes).
- Seeder: sample posts and readings in IT 221 and CS 211 (overdue, due soon, upcoming, scheduled).

**Frontend**
- Student dashboard: four groups with live countdowns from the server clock offset (every response with `server_now` re-syncs it), "Mark done" and "Undo" for readings, links to the post.
- Teacher dashboard: course cards and an activity table with completion bars.
- Course page tabs: Stream, Activities, Roster (the tab is kept in `?tab=`). Stream has pinned posts, scheduled badges, attachments, a "to read" bar with countdown, comments, and deep links (`#post-12`).
- Post composer: announcement or material, files and links, pin, comments, schedule, "to read" with due date and points. Times are entered as Philippine time.
- Notification bell with unread count (polls every minute), mark read and mark all read.

**Tests**
- Pest: 77 tests / 358 assertions. New: post permissions (students, outsiders, other teachers, co-teachers), scheduled visibility, ordering, reading activity sync, attachment privacy and upload validation, comments, dashboard grouping and time travel, late completion with server time, progress refusals, notifications (active students only, scheduled once, deadline reminders, read state), UTC storage of `+08:00` times.
- Vitest: 23 tests. New: dashboard groups, countdowns that follow the server offset when the device clock is wrong, Mark done, composer validation and `+08:00` output, Manila time helpers.
- Checked in the browser against MariaDB: student dashboard, Mark done, notifications to post deep link, teacher dashboard counts, creating and editing a "to read" material with a link. This found the timezone bug in DECISIONS #17, which is now fixed.

### Known gaps
- Docker Compose still not run; Laravel 11 advisories (DECISIONS #14).
- File upload was tested by Pest, not by hand in the browser.
- Notifications are in-app only (no email).
- Run `php artisan schedule:work` locally, or scheduled posts will not notify (they still become visible on time).

## Next: Phase 3 — Attendance
Sessions with open/close/late thresholds, optional rotating access code, verify-code → single-use capture token, LiveCapture (getUserMedia + canvas, no file upload), server timestamps, teacher roster with audited overrides, private photos with signed URLs, retention job.
