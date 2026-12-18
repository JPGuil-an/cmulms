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

## Phase 4 — Quiz engine: done (2026-12-18)

**Backend**
- Migration with question pools, questions (single answer, true/false; soft deletes), options, quizzes (window, time limit, attempts, scoring method, shuffling, review settings, integrity settings, disclosure version), pool rules, attempt grants, attempts, attempt questions (persisted option order and points), answers (`client_seq`, `change_count`) and events.
- Question bank: `GET/POST /courses/{id}/pools`, `GET/PATCH/DELETE /pools/{id}`, `POST /pools/{id}/questions`, `PATCH/DELETE /questions/{id}`, `POST /questions/{id}/duplicate`. Used questions are frozen (DECISIONS #33).
- Aiken: `AikenParser` with line-numbered errors (missing ANSWER, unknown letter, skipped option letter, too few or too many options, empty option, stray text, …), `POST /pools/{id}/import-aiken/preview` and `/confirm` (file upload or pasted text, all or nothing).
- Quizzes: `GET/POST /courses/{id}/quizzes`, `GET/PATCH/DELETE /quizzes/{id}`, `PUT /quizzes/{id}/pool-rules`. Publishing checks every pool has enough questions, creates the `quiz` activity (dashboard, due at closing time) and notifies students once.
- Attempts: `GET /quizzes/{id}/disclosure`, `POST /quizzes/{id}/attempts` (start or resume, DECISIONS #36–38), `GET /attempts/{id}`, `PUT /attempts/{id}/answers/{question}`, `POST /attempts/{id}/events`, `POST /attempts/{id}/submit`. Time-up submission via a delayed job, `lms:sweep-attempts` (every minute) and lazy finalisation (DECISIONS #39). Auto-grading by option ID; the activity progress becomes done.
- Teacher: `GET /quizzes/{id}/attempts` (every active student, their attempts and kept score), `POST /attempts/{id}/extra-time`, `/reopen`, `/force-submit`, `POST /quizzes/{id}/extra-attempt`, all with a reason and audited.
- `config/disclosure.php`: what is recorded and why, the camera statement (video stays on the device), the deterrent-only statement, "MAC addresses are not recorded", flags are not proof, who sees the records, retention, and the DPO contact placeholder.
- Seeder: IT 221 has a "SQL basics" pool imported from `docs/samples/sql-basics-aiken.txt` (12 questions), a true/false pool (6), and an open quiz drawing 8 + 4 with a 20-minute limit and 3 attempts.

**Frontend**
- Course tabs **Quizzes** (everyone) and **Question bank** (staff).
- Pool page: questions with the correct option marked and a "Used in attempts" badge; add, edit (unused only), duplicate, delete; Aiken import dialog (upload or paste → server check → line-numbered problems with the offending line → import).
- Quiz editor: settings, window in Philippine time, pool rules with "questions in pool", review settings, integrity settings (saved now, enforced in Phase 5); save draft or publish.
- Quiz page: students see the window, attempts used, kept score, Start / Resume and past attempts; teachers see the rules, publish controls and the attempts table (live countdowns, Extra time, Submit now, Reopen, Extra attempt dialogs that require a reason).
- Disclosure page before every start, generated from the server's notice; start needs the checkbox.
- Exam page: sticky header with a server-synced countdown (5 and 1 minute announcements for screen readers), question navigator, per-question "Saving… / Saved / retrying" status, a connection warning, debounced idempotent autosave with backoff retries, a leave-page warning while saves are pending, and a submit dialog that flushes pending saves and requires the honesty statement. At time-up it waits for the server's submission.
- Result page shows only what the review settings allow; the teacher's attempt view shows answers, change counts, IP and browser at start and submit, the honesty time and any events.
- Dashboard and Activities link `quiz` items to the quiz page.

**Tests**
- Pest: 137 tests / 814 assertions. New: 18 Aiken parser unit tests; question bank (permissions, validation, frozen questions and duplicate, AC 13 import errors then success, pool delete protection, quiz validation and publish checks, unpublished quizzes hidden); attempts (AC 5 disclosure, AC 6 different layouts per student and stable on refresh with no `is_correct` leaked, AC 7 resume with saved answers and reduced time, idempotent and out-of-order autosave, AC 8 delayed job and sweep grade exactly once with the browser closed, grace window then 409, capped at closing time, AC 9 fourth start refused and extra-attempt grant, window and enrollment checks, AC 12 honesty statement and grading by option ID, review settings, idempotent events with server time, audited teacher tools, kept score, rules locked after start).
- Vitest: 33 tests. New: exam resume restores answers and autosaves with increasing sequence numbers (debounced), network failure retries with the same sequence and shows a warning, submit needs the honesty statement and shows only the allowed result, hidden answers stay hidden; Aiken preview shows line errors and offers no import until fixed.
- Checked in the browser against MariaDB: student took the seeded quiz (dashboard → disclosure → exam with shuffled layout → answer saved → reload keeps layout, answer and timer → honesty submit → graded result); teacher saw the attempts table and reopened the attempt with a reason; Aiken preview showed line-numbered errors. Found and fixed: dialogs lost focus on every keystroke (DECISIONS #45).

### Known gaps
- Camera, focus, clipboard and full-screen guards, the offline queue, server-enforced violation policy, the integrity report and item analysis are Phase 5. The quiz editor already saves those settings.
- Retention of quiz attempt records ("one academic year after the term ends" in the disclosure) needs a retention job; planned with the Phase 6 retention work.
- Production JS bundle is now larger (Vite warns above 500 kB); route-level code splitting is planned for Phase 6.
- Docker Compose still not run; Laravel 11 advisories (DECISIONS #14).

## Phase 5 — Exam integrity: done (2026-12-18)

**Backend**
- Migration: `attempts.violation_count`, `violations_since`, `last_ip`, `last_fingerprint`; table `attempt_answer_changes`.
- `IntegrityReport`: episode counting (DECISIONS #46), server-side IP/device change detection (#48), per-attempt summary and report.
- Event batches now return the server's verdict (`violation_count`, `warn`, `status`); `auto_submit` finalizes the attempt as `auto_violation` on the server (#47). The browser cannot send `ip_changed` / `device_changed`.
- Desktop-only check at start and resume (#50). Reopen resets the violation count. Time-outs are stamped at the deadline (#59).
- New endpoints: `GET /attempts/{id}/report`, `GET /quizzes/{id}/item-analysis`, `GET /quizzes/{id}/export.csv` (audited).
- The demo quiz uses the `warn` policy.

**Frontend**
- Start page: disclosure plus a **system check** (browser support, connection time, desktop-only, and camera permission with a live preview when required). Start enters full screen when required and sends the device fingerprint.
- Exam shell: `useEventLog` (batched, localStorage-backed, keepalive flush on page hide), `useFocusTracking`, `useClipboardGuard`, `useFullscreen`, `useCameraFaceEvents` with a lazily loaded local MediaPipe detector, and `useAutosave` with the offline buffer (#55). Offline/online events are recorded.
- UI: an always-visible, non-dismissible **camera tile** ("Video stays on this device and is not recorded", face status), blocking overlays for a lost camera or full-screen exit (timer keeps running), the server's warning modal, an "auto-submitted" notice, an offline banner, and "About exam protections" help text that says the blocking is a deterrent only.
- Teacher: integrity report on the attempt page (flags for review, counts, event and answer timelines), leave counts in the attempts table, **Item analysis** tab, **Export CSV**.
- Guard against recording: ESLint rule plus `noRecording.test.ts` (#52).

**Tests**
- Pest: 146 tests / 960 assertions. New (9): one violation per departure and the warn policy, server auto-submit at the threshold and counting again only after a reopen, log-only never submits, the browser cannot forge IP/device events, IP/device changes recorded once each (answer save, resume, submit), desktop-only refusal, AC 10 integrity report (counts, timeline, answer changes with letters, access control), item analysis numbers (difficulty, discrimination, distribution, first attempt only), CSV export (formula escaping, columns, audit).
- Vitest: 50 tests. New: leaving the window is sent and the server's warning shown, the server's auto-submit ends the exam, clipboard and shortcut blocking with Tab untouched, camera tile visible with only face events sent (no face for 5 s → one event with its duration) and the camera-lost overlay with recovery, full-screen overlay, the offline buffer survives a reload and is re-sent, the no-recording guard (11 checks; a planted `MediaRecorder`/`toBlob` file fails both the test and ESLint).
- Checked in the browser against MariaDB: system check, exam start, a simulated window leave → server warning; copy blocked; the events request carries only event data; teacher integrity report (1 counted leave, 3 s away, 1 copy attempt), item analysis, CSV export. Found and fixed: time-outs finalized late showed the wrong submission time (#59).

### Known gaps
- The camera tile, face detection and full screen could not be tried with a real camera here (the preview browser blocks camera access); they are covered by component tests with a mocked camera and detector. The face model is in the repo; MediaPipe was confirmed to load it with the self-hosted wasm in the browser (about 1 s).
- Retention of exam records is still Phase 6. Safe Exam Browser support is a future integration.
- Production JS bundle about 610 kB before gzip (MediaPipe is a separate lazy chunk); route-level code splitting is planned for Phase 6.
- Docker Compose still not run; Laravel 11 advisories (DECISIONS #14).

## Phase 6 — Gradebook, assignments, admin, hardening: done (2026-12-18)

**Backend**
- Migration: `grade_categories`, `assignments`, `submissions`, `submission_files`; `quizzes.grade_category_id`; `users.privacy_ack_version/at`; `attempts.integrity_purged_at`.
- Assignments: `GET/POST /courses/{id}/assignments`, `GET/PATCH/DELETE /assignments/{id}`, `POST /assignments/{id}/submission` (multipart, own rate limit), `GET /assignments/{id}/submissions` (every active student), `PUT /assignments/{id}/grades/{student}`, `GET /submission-files/{id}/download` (DECISIONS #60–62). Publishing creates the dashboard activity and notifies; grading notifies the student and is audited (`grade.changed` with before/after).
- Gradebook: `GET/PUT /courses/{id}/grade-categories`, `GET /courses/{id}/gradebook`, `GET /courses/{id}/gradebook/export.csv` (audited, formula-safe), `GET /me/grades` (DECISIONS #63–64).
- Privacy: `GET /privacy` (public), `POST /privacy/acknowledge`, `GET /me/consents`, `privacy.ack` middleware, exam disclosure acceptances logged (DECISIONS #65). Retention commands `lms:purge-exam-integrity`, `lms:purge-notifications` (DECISIONS #66).
- Hardening (DECISIONS #67): security headers, tighter CORS, configurable login IP limit, health route throttled, audit log date filter inclusive of the end day, `GET /admin/system`.
- `lms:loadtest-seed` for the k6 test (DECISIONS #71). Seeder: IT 221 has categories Quizzes 30 / Laboratory 50 / Attendance 20, a graded Lab 1 (some late, some missing) and an open Lab 2.

**Frontend**
- Course tabs **Assignments** and **Gradebook** (teachers) / **Grades** (students). Assignment page: students see instructions, late policy, a submit/resubmit form (type and size checked before upload, upload progress, late warning), their submission, score and feedback; teachers get the submission list for every student and a grading dialog (score, feedback, penalty override, final score preview).
- Gradebook: category editor (weights must total 100, one attendance category), the grid (missing in red, "To grade", late marks, per-category and course %), uncategorized warning, CSV export. Student **My grades** page across courses.
- Quiz editor: grade category.
- `/privacy` page (public; acknowledgement screen after first sign-in; consent history), linked from the login page and the menu. Admin **System** page; audit log date range and expandable details.
- Route-level code splitting with a page-loading bar (DECISIONS #69).

**Docs and tooling**
- `docs/PRIVACY.md` (data, purposes, access, retention, what is not collected, DPO sign-off checklist), `docs/BACKUPS.md` with `scripts/backup.sh` / `scripts/restore.sh`, `docs/LOAD_TEST.md` with `loadtest/exam.js`.
- Playwright: `playwright.config.ts` and `e2e/app.spec.ts` (DECISIONS #70).

**Tests**
- Pest: 173 tests / 1164 assertions. New: assignments (server time, private files and download permissions, file types, resubmit, late policy and hard close, grading with penalty and audit, grading list, delete/unpublish protection), gradebook (weights validation, weighted grades with missing work, total-points mode, attendance category, student view hides unreleased scores, CSV export), privacy (public notice, server-enforced acknowledgement, consent log, exam disclosure log, integrity purge keeps scores, notification purge), hardening (headers, CORS, every route throttled, every non-public route authenticated, system page, audit date filter), load-test seeding.
- Vitest: 54 tests. New: file checks before upload, late warning and submit, graded view, category weights.
- Playwright: 4 tests passing in Edge against the dev stack (repeatable).
- Checked in the browser: privacy notice on first sign-in, student "My grades" (52.50% matches a hand calculation), Lab 2 submission with server time, teacher grading and gradebook.

### Acceptance criteria (SPEC section 10) and where they are tested
1. Lockout and admin unlock: `AuthTest`, Playwright. 2. Course access by API: `CourseAccessTest` plus the permission checks in each feature test. 3. CSV import of 500 rows with 10 bad: `StudentImportTest`. 4. Code-gated attendance with server time: `AttendanceTest`. 5, 6, 7, 8, 9, 12: `AttemptTest`. 10: `IntegrityTest`. 11: `noRecording.test.ts` + ESLint rule (camera tile component tests). 13: `AikenParserTest`, `QuestionBankTest`, `AikenImport.test.tsx`.

### Known gaps
- The k6 load test and the backup/restore scripts have **not been run**; both need a staging deployment (docs/LOAD_TEST.md, docs/BACKUPS.md).
- Docker Compose has still not been run on this machine.
- Real camera, face detection and full screen are only covered by mocked tests (the preview browser blocks the camera); try them on a laptop.
- The privacy notice and exam disclosure are drafts until the DPO signs off; the DPO contact is a placeholder.
- Accessibility pass was by inspection (labels, captions and `scope` on grade tables, focus styles, `aria-live` timer and weight total, progress bars); no automated axe audit or screen-reader session yet. WCAG AA contrast of the brand colours is not measured.
- Search fields treat `%` and `_` as wildcards (harmless; results are only broader).
- Laravel 11 advisories (DECISIONS #14).
