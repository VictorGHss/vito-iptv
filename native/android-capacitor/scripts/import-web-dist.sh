#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
WEB_DIST="${1:-$ROOT_DIR/../../apps/web/dist}"

if [ ! -f "$WEB_DIST/index.html" ]; then
  echo "[vito-android] ERRO: build web não encontrado em '$WEB_DIST'."
  echo "Compile a aplicação React em apps/web (npm run build) ou informe o caminho do dist como argumento."
  exit 1
fi

rm -rf "$ROOT_DIR/www-staging"
mkdir -p "$ROOT_DIR/www-staging"
cp -R "$WEB_DIST/." "$ROOT_DIR/www-staging/"
cd "$ROOT_DIR"
npx cap sync android
echo "[vito-android] dist do Codex importado e sincronizado com Capacitor Android."
