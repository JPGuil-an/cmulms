# CMU CISC Learner Management System

A Moodle-like LMS for the College of Information Sciences and Computing, Central Mindanao University, with a transparent exam-integrity module.

- Specification: [SPEC.md](SPEC.md) · Plan: [docs/PLAN.md](docs/PLAN.md) · Progress: [docs/PROGRESS.md](docs/PROGRESS.md) · Decisions: [docs/DECISIONS.md](docs/DECISIONS.md)
- `backend/` — Laravel 11 JSON API (`/api/v1`), Sanctum SPA cookie auth
- `frontend/` — React 18 + TypeScript + Vite SPA

## Local development (Windows / XAMPP, no Docker)

Requirements: PHP 8.2+, Composer, Node 22+, MySQL 8 or MariaDB (XAMPP).

```powershell
# 1. Database (start MySQL in the XAMPP Control Panel first)
C:\xampp\mysql\bin\mysql.exe -uroot -e "CREATE DATABASE IF NOT EXISTS cmu_lms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"

# 2. Backend
cd backend
composer install
copy .env.example .env        # on MariaDB, uncomment DB_COLLATION=utf8mb4_unicode_ci
php artisan key:generate
php artisan migrate --seed
php artisan serve --port=8000          # terminal 1
php artisan queue:work --tries=3       # terminal 2 (CSV imports, auto-submit jobs)
php artisan schedule:work              # terminal 3 (scheduled posts, reminders, attendance absences, photo retention, quiz time-up sweep)

# 3. Frontend
cd ..\frontend
npm install
npm run dev                            # http://localhost:5173 (proxies /api to :8000)
```

Demo accounts (seeded, password `password123`): admin `ADMIN-001`, teachers `T-0001` and `T-0002`, students `2026-00001` … `2026-00060`.
More dummy data (6 teachers with 2 courses each, 6 sections, 180 students with random passwords):
`php artisan lms:demo-data` (options `--teachers`, `--students`, `--password=<one for all>`). It writes the logins to
`backend/storage/app/demo-credentials.csv` (git-ignored; plain-text passwords, demo only). Running it again keeps the same
people and gives them new passwords. It refuses to run in production.
A sample import file is in [docs/samples/students-sample.csv](docs/samples/students-sample.csv).
A sample Aiken question file is in [docs/samples/sql-basics-aiken.txt](docs/samples/sql-basics-aiken.txt); the seeder imports it into IT 221 and publishes "Quiz 1: SQL basics" (sign in as `2026-00001` to take it).

## Docker

```powershell
copy backend\.env.example backend\.env   # set APP_KEY, DB_PASSWORD (= DB_ROOT_PASSWORD), DB_USERNAME=root
docker compose up -d --build
docker compose exec php php artisan migrate --seed
```
App: http://localhost:8080. Services: nginx (SPA + API proxy, security headers), php-fpm, queue worker, scheduler, MySQL 8.4, Redis.

## Tests

```powershell
cd backend;  vendor\bin\pest;  vendor\bin\pint --test
cd frontend; npm test; npm run lint; npm run typecheck
cd frontend; npm run e2e    # Playwright against the running dev servers and seeded DB; uses installed Edge
```

Load test (staging only): see docs/LOAD_TEST.md (`php artisan lms:loadtest-seed`, `loadtest/exam.js`).

## Operations
- Scheduler (`php artisan schedule:work`, the `scheduler` service) runs time-up submission, reminders, attendance finalisation and the retention jobs.
- Backups and restore: docs/BACKUPS.md (`scripts/backup.sh`, `scripts/restore.sh`).
- Privacy: docs/PRIVACY.md, including the checklist for the Data Protection Officer. The privacy notice and exam disclosure texts are drafts until the DPO approves them.
- Production: `APP_ENV=production`, `APP_DEBUG=false`, HTTPS with `SESSION_SECURE_COOKIE=true`; the admin **System** page shows the effective settings.

## Security notes
- All authorization is enforced server-side by policies; hiding menus in the UI is not a security boundary.
- Login: 3 consecutive failures per ID number + IP lock the account for 15 minutes; admins can unlock.
- Imported and admin-created accounts must change their default password on first login.
- Every API route is rate-limited and every non-public route requires sign-in (both checked by tests). API responses carry security headers; CORS allows only the frontend origin.
- Users must acknowledge the privacy notice before using the system; the server enforces it.
- See docs/DECISIONS.md #14 about the Laravel 11 end-of-life advisories.

## Exam integrity: what it does and does not do
- The camera, when a quiz requires it, is always visible to the student. Video stays in the browser; only events such as "no face for 8 s" are sent. A lint rule and a test fail the build if exam code could record or upload frames.
- Leaving the window, full-screen exits, copy/paste and shortcut attempts are recorded. Blocking copy, paste and screenshots is a **deterrent only**: a web page cannot stop operating-system screenshots or a phone camera. For high-stakes exams, use a lockdown browser; Safe Exam Browser support is a planned integration.
- The server counts violations and applies the quiz's policy (log only, warn, auto-submit). Reports are flags for review, not proof of cheating.
- MAC addresses are not recorded: browsers cannot read them. IP address, user agent and a device fingerprint are recorded at start and submit, and changes during an attempt are flagged.
