#!/usr/bin/env bash
# Switches the live API back to an earlier release and restarts it.
# Code only: migrations are expand-only (AI_RULES §108.3), so the earlier
# release runs on the current schema. Restore a database dump by hand only
# when a migration itself was wrong.
#
# Use: rollback.sh main|staging [release-id]
#   Without a release id, goes back to the release that was live before this one.
set -euo pipefail

BRANCH="${1:-}"
WANTED="${2:-}"

# shellcheck source=scripts/release-lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/release-lib.sh"
release_config "$BRANCH"

started=$SECONDS
current="$(live_release)"
if [ -z "$current" ]; then
  echo "$APP_DIR is not a release symlink. Deploy once with deploy-bundle.sh first." >&2
  exit 1
fi

target=""
if [ -n "$WANTED" ]; then
  target="$RELEASES/$WANTED"
  if [ ! -d "$target" ]; then
    echo "Release not found: $WANTED" >&2
    exit 1
  fi
else
  while read -r dir; do
    if [ "$dir" != "$current" ]; then
      target="$dir"
      break
    fi
  done < <(releases_by_recency)
fi
if [ -z "$target" ] || [ "$target" = "$current" ]; then
  echo "No earlier release to roll back to." >&2
  exit 1
fi

echo "Rolling back $SERVICE from $(basename "$current") to $(basename "$target")"
switch_live "$target"
if ! restart_service || ! wait_healthy; then
  echo "$(basename "$target") did not become healthy. Switching back to $(basename "$current")." >&2
  switch_live "$current"
  restart_service || true
  wait_healthy || echo "$(basename "$current") is not healthy either." >&2
  exit 1
fi
echo "Rolled back to $(basename "$target") in $((SECONDS - started))s"
