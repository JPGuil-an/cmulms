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

## Phase 3 — Attendance: done (2026-12-18)

**Backend**
- Migrations: `attendance_sessions` (encrypted code secret, optional rotation, `finalized_at`), `attendance_capture_tokens` (hashed, single-use), `attendance_records` (unique per session and student; server time, IP, user agent, photo, override fields).
- `POST /courses/{id}/attendance-sessions`, `GET /courses/{id}/attendance-sessions`, `GET/PATCH/DELETE /attendance-sessions/{id}`, `POST /attendance-sessions/{id}/code/regenerate`.
- Check-in: `POST /attendance-sessions/{id}/verify-code` (server-side code check → 5-minute single-use capture token), then `POST /attendance-sessions/{id}/submit` (photo + token). The server sets the time, IP and user agent, and computes present or late.
- Teacher: `GET /attendance-sessions/{id}/records` (every active student with their record and a summary), `PATCH /attendance-records/{id}` and `POST /attendance-sessions/{id}/records` (change or set a status, reason required, audited).
- Photos: re-encoded as JPEG (drops EXIF and GPS), private disk, `GET /attendance-records/{id}/photo` through a 10-minute relative signed URL plus the policy check.
- Each session is also an `attendance` activity, so it appears on the student dashboard. Check-ins, overrides and absences update its progress (present → done, late → late, absent → missed). Students are notified when a session is created.
- Scheduler: `lms:finalize-attendance` (every minute: marks absentees after close) and `lms:purge-attendance-photos` (daily: photos older than 180 days).
- Seeder: IT 221 has a finished session (25 present, 5 late, 10 absent), a session open now with a code, and CS 211 has a lab session tomorrow with a code that changes every minute.

**Frontend**
- Course page **Attendance** tab: sessions with their window and status. Teachers see check-in counts; students see their status or a Check in button.
- Session form: title, window in Philippine time, optional late threshold, optional code with optional rotation.
- Teacher session page: a large access code with a "new code in m:ss" countdown, a full-screen projector view, and a New code button. The roster has photo thumbnails (click to enlarge), server time, IP, and a Change status dialog that requires a reason. It refreshes every 10 s while the session is open.
- Student check-in: step 1 is the code (checked by the server); step 2 is LiveCapture, a mirrored live front-camera preview with a visible "Camera on" badge, Take photo, then Retake or Submit. There is no file input. The camera turns off when the student leaves the screen or submits. The screen explains exactly what is sent and when photos are deleted. It handles a blocked or missing camera (with "tell your teacher") and an expired token (back to step 1).
- Dashboard and Activities links open the attendance session page; the notification bell has an attendance icon.

**Tests**
- Pest: 96 tests / 528 assertions. New (19): AC 4 (no token without the right code, the client's time is ignored, the record time is server time), token single use and binding to its student and session, token expiry, late threshold, not open yet or closed, outsiders and other teachers, code rotation with a one-window grace, code regeneration, the photo is stored re-encoded and the signed URL rejects other users, unsigned links and expired signatures, non-image rejected, audited overrides, manual marks, absent sweep after close and undoing it on reopen, re-grading on a moved threshold without touching overrides, retention purge, delete protection, list views.
- Vitest: 28 tests. New (5): the camera is not shown or started until the server accepts the code, there is no file input, the captured frame is uploaded with the token only after Submit and the camera stops, an expired token returns to step 1, and a blocked camera shows help.
- Checked in the browser against MariaDB (teacher: code display, roster, an override with a reason; student: dashboard item, wrong code refused, correct code accepted). The preview browser blocks camera access, so the capture step was checked by sending a canvas JPEG from the page through the real verify-code and submit endpoints: 201 present, the signed photo URL serves a JPEG, and reusing the token returns 409. This found two bugs, both fixed: the roster selected a `middle_name` column that does not exist (SQLite tests did not catch it, so the tests now also check the student name), and attendance records were missing `StoresUtc`.

### Known gaps
- The real camera capture (getUserMedia on a phone) has not been tried on a device; it is covered by component tests with a mocked camera. Camera access needs HTTPS or localhost.
- Docker Compose still not run; Laravel 11 advisories (DECISIONS #14).
- The privacy notice that covers attendance photos is part of Phase 6 (`docs/PRIVACY.md`).
- The production JS bundle is about 520 kB (Vite warns above 500 kB); route-level code splitting is planned for Phase 6.

## Next: Phase 4 — Quiz engine
Pools and questions with an Aiken parser and preview, quizzes with pool rules and settings, transactional start/resume with a randomized persisted layout, server timer with forced submit and a scheduler sweep, idempotent autosave, auto-grading, extra time and reopen (audited).
