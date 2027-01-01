#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

cd "$ROOT_DIR"
if [ ! -f "$ROOT_DIR/www-staging/index.html" ]; then
  bash "$SCRIPT_DIR/use-test-shell.sh"
fi

npx cap sync android
cd "$ROOT_DIR/android"
chmod +x gradlew
./gradlew testDebugUnitTest assembleDebug --no-daemon

APK_PATH="$ROOT_DIR/android/app/build/outputs/apk/debug/app-debug.apk"
if [ -f "$APK_PATH" ]; then
  echo "[vito-android] APK debug gerado com sucesso:"
  ls -lh "$APK_PATH"
  sha256sum "$APK_PATH"
fi
