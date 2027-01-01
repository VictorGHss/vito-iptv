#!/usr/bin/env bash
# Script reproduzível para preparar Node 22, JDK 21 e Android SDK 36 em GitHub Codespaces (2-core, R$ 0)
set -euo pipefail

TOOLS_DIR="${TOOLS_DIR:-$HOME/.vito-android-tools}"
mkdir -p "$TOOLS_DIR/android-sdk/cmdline-tools"

if [ ! -d "$TOOLS_DIR/android-sdk/platforms/android-36" ]; then
  echo "[codespaces] Baixando Android Command-Line Tools..."
  curl -sSL "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip" -o /tmp/cmdline-tools.zip
  unzip -q -o /tmp/cmdline-tools.zip -d "$TOOLS_DIR/android-sdk/cmdline-tools/"
  rm -rf "$TOOLS_DIR/android-sdk/cmdline-tools/latest"
  mv "$TOOLS_DIR/android-sdk/cmdline-tools/cmdline-tools" "$TOOLS_DIR/android-sdk/cmdline-tools/latest"
  rm -f /tmp/cmdline-tools.zip

  export ANDROID_HOME="$TOOLS_DIR/android-sdk"
  export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
  yes | sdkmanager --licenses >/dev/null 2>&1 || true
  sdkmanager --install "platform-tools" "platforms;android-36" "build-tools;36.0.0"
fi

echo "[codespaces] Pronto. Exporte ANDROID_HOME=$TOOLS_DIR/android-sdk antes de executar scripts/build-debug-apk.sh."
