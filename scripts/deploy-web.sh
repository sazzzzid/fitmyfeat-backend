#!/bin/bash
set -euo pipefail

SERVICE=fitmyfeat-web
DIR=$(systemctl show -p WorkingDirectory --value "$SERVICE")

if [ -z "$DIR" ] || [ ! -d "$DIR" ]; then
  echo "No working directory for $SERVICE" >&2
  exit 1
fi

cd "$DIR"
git fetch origin main
git checkout main
git reset --hard origin/main
pnpm install --frozen-lockfile
NODE_ENV=production NODE_OPTIONS=--max-old-space-size=768 pnpm run build
sudo systemctl restart "$SERVICE"
echo "Deployed main to $SERVICE ($DIR)"
