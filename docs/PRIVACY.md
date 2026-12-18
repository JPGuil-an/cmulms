# Privacy: data, purposes, retention (RA 10173)

This describes what the CMU CISC LMS stores about people, why, who can see it, and when it is deleted.
It is written for the university **Data Protection Officer (DPO)**. The texts users see come from
`backend/config/privacy.php` (privacy notice) and `backend/config/disclosure.php` (shown before each exam).

> **Status: draft.** Neither text has been reviewed by the DPO yet. The DPO contact shown to users is a
> placeholder until `LMS_DPO_CONTACT` is set. Do not use the system for real exams before sign-off
> (checklist below).

## Personal information controller

Central Mindanao University, College of Information Sciences and Computing (`LMS_PRIVACY_CONTROLLER`).

## Data collected

| Data | Purpose | Who can see it | Retention |
|---|---|---|---|
| Name, ID number, email, role, sections, enrolments | Running classes, class lists, notifications | Teachers of the course, admins. Other students see names on posts and comments only | While the account exists; then per university records policy |
| Password (bcrypt hash only), last sign-in, failed sign-in count, lockout time | Account security, lockout after 3 failed sign-ins | Admins (not the hash) | While the account exists |
| Posts, comments, attachments | Class communication | Course members | While the course exists |
| Assignment submissions (files, text), server-recorded submission time, lateness | Grading | The student, teachers of the course, admins | While the course exists |
| Grades, quiz answers, scores, feedback | Assessment, academic record | The student (released scores only), teachers, admins | Per university academic records policy |
| Attendance status; check-in photo when the session asks for one; check-in IP and browser | Attendance verification | Teachers of the course, admins | Photos: deleted 180 days after the session (`LMS_ATTENDANCE_PHOTO_RETENTION_DAYS`). Status: kept with grades |
| Exam integrity data: start/submit IP, user agent, device fingerprint, focus/tab/full-screen events, copy/paste attempts, camera events ("no face", "several faces", "camera off"), answer-change log | Integrity review by the teacher; flags, not proof | Teachers of the course, admins | Deleted 365 days after the term ends (`LMS_EXAM_INTEGRITY_RETENTION_DAYS`); scores and answers are kept |
| Consent log: privacy-notice acknowledgements and each accepted exam disclosure, with version, time and IP | Proof that people were informed | The user (own entries, on the Privacy page), admins | While the account exists |
| Audit log: security-relevant actions with IP and user agent | Security, disputes | Admins | Per university records policy (not purged automatically) |
| In-app notifications | Informing users | The user | Read notifications deleted after 180 days (`LMS_NOTIFICATION_RETENTION_DAYS`) |

### Not collected

- **No camera video or images during exams.** The camera feed is shown to the student in a visible tile and
  processed only in their browser (face count). Only timestamped events are sent. This is enforced by a lint
  rule and a test that fail if exam code can record or upload frames (DECISIONS #52).
- **No MAC addresses.** Browsers cannot read them.
- No canvas, WebGL or audio fingerprinting. The device fingerprint is a hash of ordinary browser settings and
  only detects a change of device during an attempt (DECISIONS #49).
- No third-party analytics, trackers or CDNs. The face-detection model and runtime are served from our own server.

## How people are informed

1. **Privacy notice.** Shown at first sign-in. The server refuses API calls (except sign-out and password change)
   until the current version is acknowledged. Raising `LMS_PRIVACY_VERSION` asks everyone again. Public at `/privacy`.
2. **Exam disclosure.** Before every attempt the student sees what that quiz records and must accept the current
   version; the server rejects a start without it (acceptance criterion 5). Each acceptance is stored on the attempt
   and in the consent log.
3. Copy/paste and screenshot blocking are described as **deterrents only**, in the disclosure and the exam's help text.

## Security measures (summary)

Sanctum cookie sessions, CSRF protection, account lockout, role and enrolment checks on every API route (tested),
rate limits on every route (tested), security headers, private file storage served only to authorised users
(attendance photos through short-lived signed URLs), random stored file names, upload type and size limits,
an audit log for sign-ins, lockouts, imports, grade changes, exports, overrides and retention runs.

## Retention jobs

| Command | Schedule | What it deletes |
|---|---|---|
| `lms:purge-attendance-photos` | daily 02:30 | Check-in photos past retention (records kept) |
| `lms:purge-exam-integrity` | daily 02:45 | Exam events, answer-change log, IPs, user agents, fingerprints of attempts past retention; sets `integrity_purged_at` |
| `lms:purge-notifications` | weekly | Read notifications past retention |

They need the scheduler running (`php artisan schedule:work`, the `scheduler` service in Docker Compose).
The last integrity purge is shown on the admin **System** page and in the audit log.

## Data subject requests

Users can see their own consent history on the Privacy page. Requests for access, correction, erasure or blocking
go to the DPO. An admin can export a student's grades (gradebook CSV) and attempt data (quiz CSV, integrity
report). Account deactivation is available to admins; hard deletion of a student's records is a manual database
task today, because grades are part of the academic record. Agree the procedure with the Registrar and DPO.

## DPO sign-off checklist (before the first real exam)

- [ ] Review and approve the privacy notice text (`config/privacy.php`) and set `LMS_PRIVACY_VERSION`.
- [ ] Review and approve the exam disclosure text (`config/disclosure.php`) and set `LMS_DISCLOSURE_VERSION`.
- [ ] Set the real DPO contact in `LMS_DPO_CONTACT` and the controller name in `LMS_PRIVACY_CONTROLLER`.
- [ ] Confirm the lawful basis for each purpose (e.g. legitimate interest / performance of educational functions for exam integrity data; consent where required).
- [ ] Confirm the retention periods above, or set the `LMS_*_RETENTION_DAYS` values.
- [ ] Confirm the audit-log and academic-record retention with the Registrar.
- [ ] Confirm who has admin access, and that admins sign the university's confidentiality undertaking.
- [ ] Confirm hosting: on university servers, HTTPS only, `SESSION_SECURE_COOKIE=true`, backups encrypted at rest (see BACKUPS.md).
- [ ] Decide whether a Privacy Impact Assessment is required and whether the system must be registered with the National Privacy Commission.
- [ ] Agree the breach-response procedure (NPC notification within 72 hours of knowledge).
- [ ] Run a pilot exam with one section on the campus network and review the integrity reports with the teacher.
