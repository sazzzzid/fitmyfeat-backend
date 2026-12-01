#!/usr/bin/env bash
# Installs dependencies only when pnpm-lock.yaml changed since the last install
# in this directory. A restored node_modules with a matching stamp skips install.
set -euo pipefail

if [ ! -f pnpm-lock.yaml ]; then
  echo "pnpm-lock.yaml is missing" >&2
  exit 1
fi

if command -v sha256sum >/dev/null 2>&1; then
  hash=$(sha256sum pnpm-lock.yaml | awk '{print $1}')
else
  hash=$(shasum -a 256 pnpm-lock.yaml | awk '{print $1}')
fi

stamp=node_modules/.lockhash
if [ -d node_modules ] && [ -f "$stamp" ] && [ "$(cat "$stamp")" = "$hash" ]; then
  echo "pnpm-lock.yaml unchanged, skipping pnpm install"
  exit 0
fi

pnpm install --frozen-lockfile "$@"
echo "$hash" > "$stamp"
