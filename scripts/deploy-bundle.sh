#!/usr/bin/env bash
# Replaces the live API with a bundle built elsewhere, migrates, and restarts.
# The server does not install packages or compile TypeScript.
set -euo pipefail

BRANCH="${1:-}"
TARBALL="${2:-}"

case "$BRANCH" in
  main)
    DIR=/home/ssm-user/fitmyfeat-backend
    SERVICE=fitmyfeat-api
    ENV_FILE=.env
    ;;
  staging)
    DIR=/home/ssm-user/fitmyfeat-backend-staging
    SERVICE=fitmyfeat-stage-api
    ENV_FILE=.env.staging
    ;;
  *)
    echo "Use: deploy-bundle.sh main|staging <bundle.tar.gz>" >&2
    exit 1
    ;;
esac

if [ ! -f "$TARBALL" ]; then
  echo "Bundle not found: $TARBALL" >&2
  exit 1
fi
if [ ! -d "$DIR" ]; then
  echo "App directory not found: $DIR" >&2
  exit 1
fi
if [ ! -f "$DIR/$ENV_FILE" ]; then
  echo "Missing $DIR/$ENV_FILE" >&2
  exit 1
fi

incoming="$DIR.incoming"
backup="$DIR.previous"
rm -rf "$incoming"
mkdir -p "$incoming"
tar -xzf "$TARBALL" -C "$incoming"
cp -a "$DIR/$ENV_FILE" "$incoming/$ENV_FILE"
if [ -f "$DIR/.env" ] && [ "$ENV_FILE" != ".env" ]; then
  cp -a "$DIR/.env" "$incoming/.env"
fi
if [ -d "$DIR/uploads" ]; then
  rm -rf "$incoming/uploads"
  mv "$DIR/uploads" "$incoming/uploads"
fi

if [ "$BRANCH" = "main" ]; then
  if grep -q '^COOKIE_DOMAIN=' "$incoming/$ENV_FILE"; then
    sed -i 's|^COOKIE_DOMAIN=.*|COOKIE_DOMAIN=.fitmyfeat.com|' "$incoming/$ENV_FILE"
  else
    printf '\nCOOKIE_DOMAIN=.fitmyfeat.com\n' >> "$incoming/$ENV_FILE"
  fi
fi

port=$(awk -F= '$1 == "PORT" { print $2; exit }' "$incoming/$ENV_FILE")
port=${port:-3000}

(
  cd "$incoming"
  node --env-file="$ENV_FILE" node_modules/prisma/build/index.js migrate deploy
)

rm -rf "$backup"
mv "$DIR" "$backup"
mv "$incoming" "$DIR"

healthy() {
  tries=0
  while [ "$tries" -lt 45 ]; do
    if curl -fsS -o /dev/null "http://127.0.0.1:${port}/"; then
      return 0
    fi
    tries=$((tries + 1))
    sleep 2
  done
  return 1
}

restore() {
  if [ -d "$DIR/uploads" ] && [ -d "$backup" ]; then
    rm -rf "$backup/uploads"
    mv "$DIR/uploads" "$backup/uploads"
  fi
  if [ -d "$backup" ]; then
    rm -rf "$DIR"
    mv "$backup" "$DIR"
    sudo systemctl restart "$SERVICE" || true
  fi
}

if ! sudo systemctl restart "$SERVICE" || ! healthy; then
  echo "API did not come back on port ${port}. Restoring the previous release." >&2
  restore
  exit 1
fi

rm -rf "$backup"
echo "Deployed $BRANCH to $SERVICE"
