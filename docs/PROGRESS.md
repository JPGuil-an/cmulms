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

## Next: Phase 2 — Class space and student dashboard
Posts (announcement/material) with attachments, pinning, scheduled publish, comments; activities + activity_progress; notifications; `GET /me/dashboard` grouped Overdue / Due soon / Upcoming / Completed with `server_now`.
