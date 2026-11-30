#!/bin/sh
# Backs up the storefront's data volume (README.md §7): the conversations, messages, events and decoy
# evidence (SQLite, /app/.data/conversations.db) and the customers and orders (/app/.data/store.json).
#
#   ./backup.sh                          # in infra/deploy on the server
#   COMPOSE_PROJECT=moda-local ./backup.sh   # the local stack (docker compose -p moda-local)
#   KEEP_DAYS=30 ./backup.sh             # keep 30 days instead of 14
#
# Daily at 03:00 (crontab -e):
#   0 3 * * * cd /home/ubuntu/e-commerce-competi/infra/deploy && ./backup.sh >> backups/backup.log 2>&1
#
# VACUUM INTO writes a consistent copy while the site keeps running (WAL included). The copy is opened
# and counted inside the container before it is kept, so a broken backup fails loudly here.
set -eu
cd "$(dirname "$0")"

KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H%M%S)"
OUT="backups/$STAMP"

compose() {
  if [ -n "${COMPOSE_PROJECT:-}" ]; then docker compose -p "$COMPOSE_PROJECT" "$@"; else docker compose "$@"; fi
}

mkdir -p "$OUT"
compose exec -T storefront node -e "
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const tmp = '/app/.data/backup.db';
fs.rmSync(tmp, { force: true });
new DatabaseSync('/app/.data/conversations.db').exec(\"VACUUM INTO '\" + tmp + \"'\");
const copy = new DatabaseSync(tmp, { readOnly: true });
const n = (t) => copy.prepare('SELECT count(*) AS n FROM ' + t).get().n;
console.log('conversations ' + n('conversations') + ', messages ' + n('messages') + ', events ' + n('events') + ', evidence ' + n('evidence'));
copy.close();
JSON.parse(fs.readFileSync('/app/.data/store.json', 'utf8'));
"
compose cp storefront:/app/.data/backup.db "$OUT/conversations.db"
compose cp storefront:/app/.data/store.json "$OUT/store.json"
compose exec -T storefront rm -f /app/.data/backup.db

# Keep the last KEEP_DAYS days.
find backups -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +

echo "$(date '+%F %T') backup OK: $OUT ($(du -sh "$OUT" | cut -f1))"
