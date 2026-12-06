#!/usr/bin/env bash
# Copies the production photos and database from the Pi to the laptop.
# Usage: yarn backup   (asks for the Pi's sudo password once)
#
# Needs the "pi" alias in ~/.ssh/config (admin user with sudo). Files are only
# added or updated, never deleted, so a photo removed on the Pi stays here.
set -euo pipefail

HOST="${BACKUP_HOST:-pi}"
APP_DIR="/mnt/ssd/bay/apps/flashbak-production"
DEST="${BACKUP_DEST:-$HOME/flashbak-backup}"

echo "→ sudo on $HOST (Bay's files belong to root)"
ssh -t "$HOST" 'sudo -v'

mkdir -p "$DEST"
echo "→ copying storage/ and data/ to $DEST"
# The album zip is rebuilt from the photos on demand: no need to copy it.
rsync -a --info=stats1 --rsync-path="sudo rsync" --exclude album-zip \
  "$HOST:$APP_DIR/storage" "$HOST:$APP_DIR/data" "$DEST/"

photos=$(find "$DEST/storage" -type f ! -name '*.meta.json' | wc -l)
echo "✓ backup done: $photos file(s) in $DEST/storage, database in $DEST/data/app.db"

# Retention (Q29): the Pi deletes everything N days after the reveal; this
# copy is the organizer's to delete, with yarn backup:purge.
bash "$(dirname "$0")/retention.sh" || true
