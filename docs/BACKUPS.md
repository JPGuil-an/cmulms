# Backups and restore

What must be backed up:

1. **The MySQL database** (`cmu_lms`): users, courses, grades, attempts, logs.
2. **Private storage** (`backend/storage/app`, the `storage` volume in Docker): assignment submissions,
   post attachments, attendance photos.
3. **Configuration**: `backend/.env` (contains `APP_KEY`, which encrypts attendance code secrets and sessions).
   Keep a copy in the university's secrets vault, **not** next to the backups.

Redis holds only the queue, cache, rate-limit counters and sessions; it does not need a backup.
After a restore, users sign in again.

## Nightly backup (Docker Compose)

`scripts/backup.sh` writes a timestamped folder with `db.sql.gz` (a `mysqldump --single-transaction`, so exams
keep running), `storage.tar.gz` and `SHA256SUMS`, checks that both archives are readable and the dump is
complete, and deletes folders older than 14 days (`KEEP_DAYS`).

```sh
# crontab -e on the Docker host: 17:15 UTC = 01:15 Philippine time, outside class and exam hours
15 17 * * * cd /srv/cmu-lms && DB_ROOT_PASSWORD=... ./scripts/backup.sh >> /var/log/lms-backup.log 2>&1
```

Then copy the folder **off the server** (a second machine or the university's backup storage), for example with
`rsync -a /var/backups/cmu-lms/ backup-host:/backups/cmu-lms/`. Backups contain personal data (RA 10173):
store them encrypted at rest, restrict access to the system administrators, and apply the same retention.
Keep at least 14 daily and 8 weekly copies; keep one copy per term end until grades are final.

### Without Docker (XAMPP / a plain server)

```sh
mysqldump -uroot -p --single-transaction --routines --triggers --hex-blob cmu_lms | gzip > db.sql.gz
tar -C backend/storage/app -czf storage.tar.gz .
```

On Windows, schedule the same commands with Task Scheduler.

## Restore

`scripts/restore.sh <backup folder>` verifies the checksums, asks you to type `RESTORE`, puts the app in
maintenance mode, stops the queue worker and scheduler, loads the dump, replaces the private files, runs
pending migrations, clears caches and brings the app back.

Manual steps if the script cannot be used:

1. `php artisan down`; stop the queue worker and scheduler.
2. `gunzip -c db.sql.gz | mysql -uroot -p cmu_lms`
3. Empty `backend/storage/app` and `tar -C backend/storage/app -xzf storage.tar.gz`
4. `php artisan migrate --force && php artisan optimize:clear`
5. Start the worker and scheduler; `php artisan up`.

Attempts that were in progress at backup time are finalized by the scheduler sweep as soon as it runs again
(their deadline has usually passed), exactly as if the server had been down.

## Test the restore (each term)

A backup is only proven by restoring it. Once per term, and after any change to the scripts:

1. Restore the latest backup on a **separate** machine or a throwaway Compose project
   (`docker compose -p lms-restore-test up -d`), never on production.
2. Check: you can sign in as an admin; the course list and a gradebook load; a submission file downloads;
   an attendance photo inside the retention period opens; `php artisan migrate:status` shows nothing pending.
3. Record the date, backup folder and result here:

| Date | Backup | Restored on | Result | By |
|---|---|---|---|---|
| _not yet tested_ | | | | |

The scripts in this repository have not been run against a real deployment yet; the first restore test should
be done before the system holds real data.
