#!/usr/bin/env bash
# Unit tests for the website's pure modules (dashboard specs, CSV, sections), run with Deno.
# Extensionless imports inside src/ need --unstable-sloppy-imports.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.deno/bin:$PATH"
DENO_NO_PACKAGE_JSON=1 deno test --unstable-sloppy-imports --node-modules-dir=none -A tests/web/ "$@"
