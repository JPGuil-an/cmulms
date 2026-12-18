#!/usr/bin/env sh
# Nightly backup for the Docker Compose deployment: a consistent MySQL dump and the private storage volume.
# Run from the repository root on the Docker host, e.g. cron:  15 1 * * * cd /srv/cmu-lms && ./scripts/backup.sh >> /var/log/lms-backup.log 2>&1
# Needs DB_ROOT_PASSWORD in the environment (the same value as in docker-compose / .env).
set -eu

BACKUP_DIR="${BACKUP_DIR:-/var/backups/cmu-lms}"
KEEP_DAYS="${KEEP_DAYS:-14}"
DB="${DB_DATABASE:-cmu_lms}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
DEST="$BACKUP_DIR/$STAMP"
mkdir -p "$DEST"
umask 077

echo "[$STAMP] dumping database $DB"
# --single-transaction: consistent InnoDB snapshot without locking the exam tables.
docker compose exec -T -e MYSQL_PWD="$DB_ROOT_PASSWORD" mysql \
  mysqldump -uroot --single-transaction --routines --triggers --hex-blob --default-character-set=utf8mb4 "$DB" \
  | gzip -9 > "$DEST/db.sql.gz"

echo "[$STAMP] archiving private storage (submissions, attachments, attendance photos)"
docker compose exec -T php tar -C /var/www/backend/storage/app -czf - . > "$DEST/storage.tar.gz"

( cd "$DEST" && sha256sum db.sql.gz storage.tar.gz > SHA256SUMS )

# Sanity checks: a dump that is empty or unreadable is worse than no backup, because it looks fine.
gzip -t "$DEST/db.sql.gz"
tar -tzf "$DEST/storage.tar.gz" > /dev/null
gunzip -c "$DEST/db.sql.gz" | tail -n 1 | grep -q "Dump completed" || { echo "dump looks incomplete" >&2; exit 1; }

echo "[$STAMP] removing backups older than $KEEP_DAYS days"
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime "+$KEEP_DAYS" -exec rm -rf {} +

echo "[$STAMP] done: $DEST ($(du -sh "$DEST" | cut -f1))"
