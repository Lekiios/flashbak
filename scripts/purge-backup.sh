#!/usr/bin/env bash
# Deletes the laptop backup of the album (Q29): photos and database copied by
# `yarn backup`. Run it once the retention is over; the Pi deletes its own.
# Usage: yarn backup:purge   (asks before deleting)
set -euo pipefail

DEST="${BACKUP_DEST:-$HOME/flashbak-backup}"

if [ ! -d "$DEST" ]; then
  echo "Nothing to delete: $DEST does not exist."
  exit 0
fi

bash "$(dirname "$0")/retention.sh" || echo "  (the retention is not over: are you sure?)"

files=$(find "$DEST" -type f | wc -l)
size=$(du -sh "$DEST" | cut -f1)
echo "This deletes $DEST: $files file(s), $size (photos, database with first names and emails)."
read -r -p "Type DELETE to confirm: " answer
if [ "$answer" != "DELETE" ]; then
  echo "Nothing deleted."
  exit 1
fi
rm -rf -- "$DEST"
echo "✓ $DEST deleted."
