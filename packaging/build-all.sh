#!/usr/bin/env bash
# Builds every artifact this fork ships: the Android APK and the macOS DMG.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

bash "$SCRIPT_DIR/build-android.sh"
bash "$SCRIPT_DIR/build-mac-dmg.sh"

printf '\n\033[1;32mAll artifacts:\033[0m\n'
ls -lhR "$SCRIPT_DIR/out"
