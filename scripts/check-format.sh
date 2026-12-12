#!/usr/bin/env bash
# prettier --check on the TypeScript files changed since <base>.
# The repo predates the prettier gate (most files are not formatted yet), so
# CI checks only what a change touches. After a one-time `pnpm format` commit,
# CI can switch to `prettier --check "src/**/*.ts" "test/**/*.ts"`.
#
# Use: check-format.sh <base-ref-or-sha>
set -euo pipefail

BASE="${1:-}"
if [ -z "$BASE" ] || [ "$BASE" = "0000000000000000000000000000000000000000" ]; then
  echo "No base commit to compare with. Skipping the format check."
  exit 0
fi
if ! git cat-file -e "$BASE^{commit}" 2>/dev/null; then
  echo "Base $BASE is not in the history (force push?). Skipping the format check."
  exit 0
fi

files=()
while IFS= read -r file; do
  files+=("$file")
done < <(git diff --name-only --diff-filter=ACMR "$BASE"...HEAD -- 'src/*.ts' 'test/*.ts' | sort -u)
if [ "${#files[@]}" -eq 0 ]; then
  echo "No changed TypeScript files."
  exit 0
fi
pnpm exec prettier --check "${files[@]}"
