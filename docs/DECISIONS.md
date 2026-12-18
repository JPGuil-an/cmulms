# Decisions

Judgment calls made where SPEC.md was ambiguous or the environment forced a choice.

| # | Decision | Reason |
|---|---|---|
| 1 | Primary keys are auto-increment `bigint`; `id_number` is a unique business key. | Spec allows either; bigints are simplest with Laravel defaults and MySQL. |
| 2 | PHP 8.2 is the minimum (`composer.json`); Docker image uses PHP 8.3. | The dev machine runs XAMPP PHP 8.2.12. Laravel 11 supports 8.2; no 8.3-only features are used. |
| 3 | Local dev without Docker uses `QUEUE_CONNECTION=database`, `CACHE_STORE=database`; Docker/production uses Redis. | No Redis on the dev machine. The code only uses framework abstractions, so the driver is config. |
| 4 | Tests run on SQLite in-memory. | Fast and needs no server. Row locks (`lockForUpdate`) are no-ops on SQLite, so the max-attempts race is additionally protected by the `unique(quiz_id,user_id,attempt_no)` index. |
| 5 | Login lockout: 3 failures per `id_number|ip` via `RateLimiter`, plus a per-account `locked_until` set on the 3rd failure so the lock is visible to admins and survives cache flushes. Admin unlock clears both. | The spec wants admins to unlock early; a DB column makes that auditable and listable. |
| 6 | Login failures return a generic "Invalid ID number or password" message with `attempts_remaining`; lockouts return HTTP 423 with `locked_until`. | Generic message avoids account enumeration while meeting the "remaining attempts" requirement. |
| 7 | Default password for imported students: random 10 chars, shown once in the import report (not stored in plain text after the report is downloaded). Configurable via `LMS_DEFAULT_PASSWORD_MODE=random|pattern` (pattern = `CMU` + last 4 of ID number + `!`). | Spec allows either; random is safer. |
| 8 | CSV import: the preview validates and stores the parsed rows in `import_batches.summary`; confirm dispatches `ProcessStudentImport`. Unknown section codes are rejected unless `auto_create_sections=1` is passed at preview time. | Matches spec flow upload → preview → confirm → job → report. |
| 9 | Sections are scoped to a term; imports resolve section codes in the current term (`terms.is_current`) unless `term_id` is given. | `sections.code` is unique per term. |
| 10 | `APP_TIMEZONE=UTC` (so the DB holds UTC); `LMS_TIMEZONE=Asia/Manila` is the display/business timezone. The API returns ISO-8601 with offset; the frontend formats in Asia/Manila regardless of device timezone. | Laravel writes timestamps in the app timezone, so UTC storage requires a UTC app timezone. |
| 11 | Added `section_students` (section ↔ student membership). | The spec's data model has no link between a student and a section, but CSV `section_code` and "enroll by section code" need one. |
| 12 | Default passwords from an import are written to an **encrypted** file and can be downloaded **once** (`GET /imports/{id}/credentials.csv`), then deleted. The error report is a separate CSV. | "Shown once in the report" without keeping plaintext passwords around. |
| 13 | Single resources are returned unwrapped; lists are paginated `{ data, meta, links }`. Login lockout returns HTTP 423. | Simpler client code; 423 lets the UI distinguish a lock from a wrong password. |
| 14 | **Laravel 11 is end-of-life and `composer audit` reports 35 advisories against laravel/framework 11.x, fixed only in 12.77+/13.46+.** Kept on 11 because SPEC marks the stack non-negotiable; upgrading to Laravel 12 is recommended before production and needs the product owner's approval. | Security. |
| 15 | Local dev uses XAMPP MariaDB with `DB_COLLATION=utf8mb4_unicode_ci`; Docker uses MySQL 8.4 with the default collation. | MariaDB lacks `utf8mb4_0900_ai_ci`. |
