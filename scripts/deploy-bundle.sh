#!/usr/bin/env bash
# Installs a bundle built by GitHub Actions as a new release, migrates, and
# switches the live symlink to it. The server does not install packages or
# compile TypeScript.
#
# Layout (BE-P0-03):
#   $APP_DIR                    symlink to the live release (the systemd unit's WorkingDirectory)
#   $ROOT/releases/<sha>/       one unpacked bundle per deploy; the last $KEEP_RELEASES are kept
#   $ROOT/shared/               env files, uploads/, and storage/, linked into every release
#   $ROOT/backups/              pg_dump files taken before migrating main, kept $BACKUP_DAYS days
#
# Migrations must be expand-only (AI_RULES §108.3): rollback restores code,
# never the schema, so the previous release must run on the new schema.
#
# Use: deploy-bundle.sh main|staging <bundle.tar.gz> [release-id]
set -euo pipefail

BRANCH="${1:-}"
TARBALL="${2:-}"
RELEASE_ID="${3:-$(date -u +%Y%m%d%H%M%S)}"

# shellcheck source=scripts/release-lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/release-lib.sh"
release_config "$BRANCH"

if [ ! -f "$TARBALL" ]; then
  echo "Bundle not found: $TARBALL" >&2
  exit 1
fi
if [[ ! "$RELEASE_ID" =~ ^[A-Za-z0-9._-]+$ ]]; then
  echo "Release id must be letters, digits, dot, dash, or underscore: $RELEASE_ID" >&2
  exit 1
fi

adopt_legacy_layout
if [ ! -f "$SHARED/$ENV_FILE" ]; then
  echo "Missing $SHARED/$ENV_FILE" >&2
  exit 1
fi

if [ "$BRANCH" = "main" ]; then
  if grep -q '^COOKIE_DOMAIN=' "$SHARED/$ENV_FILE"; then
    sed -i.bak 's|^COOKIE_DOMAIN=.*|COOKIE_DOMAIN=.fitmyfeat.com|' "$SHARED/$ENV_FILE"
    rm -f "$SHARED/$ENV_FILE.bak"
  else
    printf '\nCOOKIE_DOMAIN=.fitmyfeat.com\n' >> "$SHARED/$ENV_FILE"
  fi
fi

release="$RELEASES/$RELEASE_ID"
incoming="$release.incoming"
if [ -e "$release" ]; then
  echo "Release $RELEASE_ID already exists. Use rollback.sh to switch to it." >&2
  exit 1
fi
rm -rf "$incoming"
mkdir -p "$incoming"
tar -xzf "$TARBALL" -C "$incoming"
link_shared "$incoming"

if [ "$BRANCH" = "main" ]; then
  backup_database "$RELEASE_ID"
fi

echo "Migrating with release $RELEASE_ID"
if ! (cd "$incoming" && node --env-file="$ENV_FILE" node_modules/prisma/build/index.js migrate deploy); then
  echo "Migration failed. The live release was not changed and the service was not restarted." >&2
  rm -rf "$incoming"
  exit 1
fi

mv "$incoming" "$release"
previous="$(live_release)"
switch_live "$release"
echo "Switched $APP_DIR to $RELEASE_ID (previous: ${previous:-none})"

if ! restart_service || ! wait_healthy; then
  echo "Release $RELEASE_ID did not become healthy on port $(service_port)." >&2
  if [ -n "$previous" ] && [ -d "$previous" ]; then
    echo "Restoring $(basename "$previous")." >&2
    switch_live "$previous"
    restart_service || true
    wait_healthy || echo "The previous release is not healthy either." >&2
  fi
  exit 1
fi

prune_releases
echo "Deployed $BRANCH release $RELEASE_ID to $SERVICE"
