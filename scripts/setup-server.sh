#!/usr/bin/env bash
# One-time setup for the fitmyfeat-api t3.small (Ubuntu). Safe to re-run.
# Run as the SSH user, not as root:  bash scripts/setup-server.sh
#
# Creates Node 24 and pnpm 10 on /usr/bin (visible to non-login SSH and systemd),
# /opt/fitmyfeat-api/{releases,shared}, the fitmyfeat-api unit, and a sudoers
# rule that allows only `systemctl restart fitmyfeat-api` without a password.
# The unit stays inactive until a deploy creates /opt/fitmyfeat-api/current.
#
# This host runs the Nest API (`node dist/main`), not the Next.js site.
# The site keeps port 3001. This process listens on port 3000.
#
# PostgreSQL runs on this host. The first run creates the fitmyfeat role and
# database and appends DATABASE_URL to /opt/fitmyfeat-api/shared/.env.
# JWT_SECRET, SUPER_ADMIN_EMAIL, and SUPER_ADMIN_PASSWORD still have to be
# filled in there before the first deploy. A deploy builds `dist/`, installs
# dependencies, generates the Prisma client, dumps the database, and runs
# `prisma migrate deploy` inside the release that `current` points at.
#
# Member images, logos, and private files (proofs, documents) are written under
# the process working directory. Those two trees live in `shared` and are
# linked into each release on start, so a new release does not drop them.
#
# Still done in AWS: a public address, port 22 open to GitHub's runners, and
# the deploy public key in this user's ~/.ssh/authorized_keys. A security group
# or a reverse proxy has to expose port 3000. Set TRUST_PROXY in the shared
# env only when a proxy is in front of this process.
set -euo pipefail

if [ "$(id -u)" -eq 0 ]; then
  echo "Run as the SSH user, not root: bash scripts/setup-server.sh" >&2
  exit 1
fi

SVC_USER="$(id -un)"
APP_DIR=/opt/fitmyfeat-api
SERVICE=fitmyfeat-api
PORT=3000

echo "== curl (health check during deploy) =="
if ! command -v curl >/dev/null 2>&1; then
  sudo apt-get update
  sudo apt-get install -y curl
fi

echo "== Node 24 (NodeSource, installs to /usr/bin) =="
if [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" != "24" ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
node -v

echo "== pnpm 10 (global, /usr/bin) =="
if [ "$(pnpm --version 2>/dev/null | cut -d. -f1 || true)" != "10" ]; then
  sudo npm install -g pnpm@10
fi
pnpm --version

echo "== App directories =="
sudo mkdir -p "$APP_DIR/releases" "$APP_DIR/shared/uploads" "$APP_DIR/shared/storage"
sudo chown -R "$SVC_USER:$SVC_USER" "$APP_DIR"
chmod 700 "$APP_DIR/shared" "$APP_DIR/shared/uploads" "$APP_DIR/shared/storage"

echo "== PostgreSQL (local only) =="
sudo apt-get install -y postgresql postgresql-client
sudo systemctl enable --now postgresql
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='fitmyfeat'" | grep -q 1; then
  DB_PASS="$(openssl rand -hex 24)"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE ROLE fitmyfeat LOGIN PASSWORD '$DB_PASS';"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -c "CREATE DATABASE fitmyfeat OWNER fitmyfeat;"
  echo "DATABASE_URL=\"postgresql://fitmyfeat:${DB_PASS}@127.0.0.1:5432/fitmyfeat?schema=public\"" >> "$APP_DIR/shared/.env"
fi

if [ ! -f "$APP_DIR/shared/.env" ]; then
  cat > "$APP_DIR/shared/.env" << 'ENV'
# Required before the API will stay up. The seed refuses to boot without all four.
# DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/fitmyfeat?schema=public
# JWT_SECRET=
# SUPER_ADMIN_EMAIL=
# SUPER_ADMIN_PASSWORD=
#
# Browser origin allowed in addition to the fitmyfeat.com hosts hardcoded in the API.
FRONTEND_ORIGIN=https://fitmyfeat.com
# TRUST_PROXY=1
# COOKIE_DOMAIN=.fitmyfeat.com
ENV
  echo "Created $APP_DIR/shared/.env"
fi
# Postgres may have just created the file with DATABASE_URL only.
if ! grep -q '^FRONTEND_ORIGIN=' "$APP_DIR/shared/.env"; then
  cat >> "$APP_DIR/shared/.env" << 'ENV'

# Required before the API will stay up. The seed refuses to boot without these.
# JWT_SECRET=
# SUPER_ADMIN_EMAIL=
# SUPER_ADMIN_PASSWORD=
#
# Browser origin allowed in addition to the fitmyfeat.com hosts hardcoded in the API.
FRONTEND_ORIGIN=https://fitmyfeat.com
# TRUST_PROXY=1
# COOKIE_DOMAIN=.fitmyfeat.com
ENV
fi
chmod 600 "$APP_DIR/shared/.env"

echo "== systemd unit =="
sudo tee "/etc/systemd/system/$SERVICE.service" > /dev/null << UNIT
[Unit]
Description=fitmyfeat-api (NestJS)
After=network.target postgresql.service
Wants=postgresql.service
ConditionPathExists=$APP_DIR/current

[Service]
Type=simple
User=$SVC_USER
Group=$SVC_USER
WorkingDirectory=$APP_DIR/current
Environment=NODE_ENV=production
Environment=PORT=$PORT
Environment=PATH=/usr/local/bin:/usr/bin:/bin
EnvironmentFile=-$APP_DIR/shared/.env
ExecStartPre=/usr/bin/bash -c 'if [ -e uploads ] && [ ! -L uploads ]; then rm -rf uploads; fi; if [ -e storage ] && [ ! -L storage ]; then rm -rf storage; fi; ln -sfn $APP_DIR/shared/uploads uploads && ln -sfn $APP_DIR/shared/storage storage'
ExecStart=/usr/bin/node dist/main
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable "$SERVICE"

echo "== sudoers: passwordless restart of $SERVICE only =="
RULE="/etc/sudoers.d/$SERVICE-deploy"
echo "$SVC_USER ALL=(root) NOPASSWD: /usr/bin/systemctl restart $SERVICE" | sudo tee "$RULE.tmp" > /dev/null
sudo chmod 440 "$RULE.tmp"
sudo visudo -cf "$RULE.tmp"
sudo mv "$RULE.tmp" "$RULE"

echo "== Swap (2 GB) for a 2 GB instance =="
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
fi

echo "Done. PostgreSQL is local. DATABASE_URL is written to $APP_DIR/shared/.env when the fitmyfeat role is created."
echo "Fill in JWT_SECRET, SUPER_ADMIN_EMAIL, and SUPER_ADMIN_PASSWORD in that file."
echo "Add the deploy key to ~/.ssh/authorized_keys, open port 22 to GitHub runners,"
echo "and expose port $PORT. The service starts once a deploy creates $APP_DIR/current."
