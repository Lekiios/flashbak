#!/usr/bin/env bash
# Says when the album's retention ends (Q29), from the production event.
# Prints a reminder to run `yarn backup:purge` once it is over.
# Exit 0: retention over. Exit 1: not over, or unknown.
set -uo pipefail

ENV_FILE="$(dirname "$0")/../.env.production"
URL="${FLASHBAK_URL:-https://elsl-server.freeboxos.fr}"

token=$(grep '^ADMIN_TOKEN=' "$ENV_FILE" 2>/dev/null | cut -d= -f2-)
if [ -z "$token" ]; then
  echo "· retention: no ADMIN_TOKEN in .env.production, cannot check"
  exit 1
fi

expires=$(curl -fsS -H "x-admin-token: $token" "$URL/api/admin/event" | sed -n 's/.*"expiresAt":"\([^"]*\)".*/\1/p')
if [ -z "$expires" ]; then
  echo "· retention: no reveal set yet"
  exit 1
fi

if [ "$(date -u +%s)" -ge "$(date -u -d "$expires" +%s)" ]; then
  echo "⚠ retention over since $expires: the Pi has deleted the album. Delete this copy too: yarn backup:purge"
  exit 0
fi
echo "· retention: the album is deleted on $expires (then run yarn backup:purge)"
exit 1
