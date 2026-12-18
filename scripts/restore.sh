#!/usr/bin/env sh
# Restore a backup made by scripts/backup.sh into the running Docker Compose stack.
# Usage: DB_ROOT_PASSWORD=... ./scripts/restore.sh /var/backups/cmu-lms/20270115T011500Z
# This REPLACES the current database and private files. Stop users first (maintenance mode below).
set -eu

SRC="${1:?give the backup folder}"
DB="${DB_DATABASE:-cmu_lms}"
( cd "$SRC" && sha256sum -c SHA256SUMS )

printf 'This replaces database %s and all private files with %s. Type RESTORE to continue: ' "$DB" "$SRC"
read -r answer
[ "$answer" = "RESTORE" ] || { echo "cancelled"; exit 1; }

docker compose exec -T php php artisan down --retry=60
docker compose stop queue scheduler

gunzip -c "$SRC/db.sql.gz" | docker compose exec -T -e MYSQL_PWD="$DB_ROOT_PASSWORD" mysql mysql -uroot "$DB"
docker compose exec -T php sh -c 'find /var/www/backend/storage/app -mindepth 1 -delete'
docker compose exec -T php tar -C /var/www/backend/storage/app -xzf - < "$SRC/storage.tar.gz"

docker compose exec -T php php artisan migrate --force   # no-op unless the backup predates a migration
docker compose exec -T php php artisan optimize:clear
docker compose start queue scheduler
docker compose exec -T php php artisan up
echo "restored from $SRC"
