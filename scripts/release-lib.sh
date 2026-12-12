#!/usr/bin/env bash
# Shared functions for deploy-bundle.sh and rollback.sh. Source it; do not run it.
#
# DEPLOY_HOME, KEEP_RELEASES, BACKUP_DAYS, and HEALTH_TIMEOUT_SECONDS can be
# overridden from the environment (the deploy-script tests use this).

release_config() {
  local branch="$1"
  local home="${DEPLOY_HOME:-/home/ssm-user}"
  case "$branch" in
    main)
      APP_DIR="$home/fitmyfeat-backend"
      SERVICE=fitmyfeat-api
      ENV_FILE=.env
      ;;
    staging)
      APP_DIR="$home/fitmyfeat-backend-staging"
      SERVICE=fitmyfeat-stage-api
      ENV_FILE=.env.staging
      ;;
    *)
      echo "Use: $(basename "$0") main|staging ..." >&2
      exit 1
      ;;
  esac
  ROOT="$APP_DIR-releases"
  RELEASES="$ROOT/releases"
  SHARED="$ROOT/shared"
  BACKUPS="$ROOT/backups"
  KEEP_RELEASES="${KEEP_RELEASES:-5}"
  BACKUP_DAYS="${BACKUP_DAYS:-7}"
  HEALTH_TIMEOUT_SECONDS="${HEALTH_TIMEOUT_SECONDS:-60}"
}

# Converts the old single-directory layout ($APP_DIR is a real directory) to
# releases/ + shared/. Runs once; later deploys find $APP_DIR is a symlink.
adopt_legacy_layout() {
  mkdir -p "$RELEASES" "$SHARED" "$BACKUPS"
  if [ -L "$APP_DIR" ]; then
    mkdir -p "$SHARED/uploads" "$SHARED/storage"
    return 0
  fi
  if [ ! -d "$APP_DIR" ]; then
    echo "App directory not found: $APP_DIR" >&2
    exit 1
  fi
  local name
  for name in "$ENV_FILE" .env uploads storage; do
    if [ -e "$APP_DIR/$name" ] && [ ! -L "$APP_DIR/$name" ]; then
      if [ -e "$SHARED/$name" ]; then
        echo "Both $APP_DIR/$name and $SHARED/$name exist. Resolve by hand." >&2
        exit 1
      fi
      mv "$APP_DIR/$name" "$SHARED/$name"
    fi
  done
  mkdir -p "$SHARED/uploads" "$SHARED/storage"
  local legacy
  legacy="$RELEASES/legacy-$(date -u +%Y%m%d%H%M%S)"
  mv "$APP_DIR" "$legacy"
  link_shared "$legacy"
  ln -s "$legacy" "$APP_DIR"
  echo "Moved the existing install to $legacy and linked $APP_DIR to it."
}

# Links env files, uploads/, and storage/ from shared/ into one release.
link_shared() {
  local dir="$1"
  local name
  for name in "$ENV_FILE" .env; do
    if [ -e "$SHARED/$name" ]; then
      rm -rf "${dir:?}/$name"
      ln -s "$SHARED/$name" "$dir/$name"
    fi
  done
  for name in uploads storage; do
    rm -rf "${dir:?}/$name"
    ln -s "$SHARED/$name" "$dir/$name"
  done
}

# Absolute path of the live release, or nothing if $APP_DIR is not a symlink.
live_release() {
  if [ -L "$APP_DIR" ]; then
    readlink "$APP_DIR"
  fi
}

# Points $APP_DIR at a release. Atomic with GNU mv -T; falls back to ln -sfn.
switch_live() {
  local target="$1"
  local link="$APP_DIR.switch.$$"
  rm -f "$link"
  ln -s "$target" "$link"
  if ! mv -T "$link" "$APP_DIR" 2>/dev/null; then
    rm -f "$link"
    ln -sfn "$target" "$APP_DIR"
  fi
  # The newest mtime marks the most recently live release, for rollback and pruning.
  touch "$target"
}

service_port() {
  local port
  port=$(awk -F= '$1 == "PORT" { gsub(/["\r ]/, "", $2); print $2; exit }' "$SHARED/$ENV_FILE" 2>/dev/null || true)
  echo "${port:-3000}"
}

restart_service() {
  sudo systemctl restart "$SERVICE"
}

# Polls /health/ready until 200, for up to HEALTH_TIMEOUT_SECONDS. A release
# built before BE-P1-01 has no /health/ready (404), so GET / is accepted then.
wait_healthy() {
  local port base code deadline
  port="$(service_port)"
  base="http://127.0.0.1:$port"
  deadline=$((SECONDS + HEALTH_TIMEOUT_SECONDS))
  while [ "$SECONDS" -lt "$deadline" ]; do
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$base/health/ready" || true)
    if [ "$code" = "200" ]; then
      return 0
    fi
    if [ "$code" = "404" ] && curl -fsS -o /dev/null --max-time 3 "$base/"; then
      return 0
    fi
    sleep 1
  done
  return 1
}

# Release directories, most recently live first. Skips half-unpacked ones.
releases_by_recency() {
  local dir
  # shellcheck disable=SC2012
  ls -1dt "$RELEASES"/*/ 2>/dev/null | while read -r dir; do
    dir="${dir%/}"
    case "$dir" in
      *.incoming) ;;
      *) echo "$dir" ;;
    esac
  done
}

# Keeps the KEEP_RELEASES most recently live releases. Never removes the live one.
prune_releases() {
  local live index=0 dir
  live="$(live_release)"
  while read -r dir; do
    index=$((index + 1))
    if [ "$index" -gt "$KEEP_RELEASES" ] && [ "$dir" != "$live" ]; then
      rm -rf "$dir"
    fi
  done < <(releases_by_recency)
}

# pg_dump before migrating main. The URL is passed by environment, not argv,
# so the password does not show in the process list.
backup_database() {
  local release_id="$1"
  local url file
  url=$(awk 'index($0, "DATABASE_URL=") == 1 { sub(/^DATABASE_URL=/, ""); gsub(/^["\047]|["\047]\r?$/, ""); print; exit }' "$SHARED/$ENV_FILE")
  if [ -z "$url" ]; then
    echo "DATABASE_URL is missing from $SHARED/$ENV_FILE" >&2
    exit 1
  fi
  if ! command -v pg_dump >/dev/null 2>&1; then
    if [ "${ALLOW_DEPLOY_WITHOUT_BACKUP:-}" = "1" ]; then
      echo "pg_dump is not installed. Skipping the backup because ALLOW_DEPLOY_WITHOUT_BACKUP=1." >&2
      return 0
    fi
    echo "pg_dump is not installed. Install postgresql-client, or set ALLOW_DEPLOY_WITHOUT_BACKUP=1 for this run." >&2
    exit 1
  fi
  file="$BACKUPS/$(date -u +%Y%m%d%H%M%S)-$release_id.dump"
  echo "Backing up the database to $file"
  if ! DB_URL="$url" OUT_FILE="$file" node -e '
    const url = new URL(process.env.DB_URL);
    const env = { ...process.env };
    delete env.DB_URL;
    env.PGHOST = url.hostname;
    env.PGPORT = url.port || "5432";
    env.PGUSER = decodeURIComponent(url.username);
    env.PGPASSWORD = decodeURIComponent(url.password);
    env.PGDATABASE = decodeURIComponent(url.pathname.slice(1));
    const sslmode = url.searchParams.get("sslmode");
    if (sslmode) env.PGSSLMODE = sslmode;
    const run = require("node:child_process").spawnSync(
      "pg_dump", ["--format=custom", "--no-owner", "--file", process.env.OUT_FILE],
      { env, stdio: "inherit" },
    );
    process.exit(run.status ?? 1);
  '; then
    rm -f "$file"
    echo "The database backup failed. Nothing was migrated." >&2
    exit 1
  fi
  chmod 600 "$file"
  find "$BACKUPS" -name '*.dump' -type f -mtime +"$BACKUP_DAYS" -delete
}
