#!/bin/bash
set -euo pipefail

echo "This server no longer compiles the API." >&2
echo "GitHub Actions builds the bundle and scripts/deploy-bundle.sh installs it." >&2
exit 1
