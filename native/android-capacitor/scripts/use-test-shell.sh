#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

rm -rf "$ROOT_DIR/www-staging"
mkdir -p "$ROOT_DIR/www-staging"
cp -R "$ROOT_DIR/test-shell/." "$ROOT_DIR/www-staging/"
echo "[vito-android] Shell diagnóstico copiado para www-staging/"
