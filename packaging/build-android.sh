#!/usr/bin/env bash
# Builds the Android debug APK and copies it into packaging/out/android/.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

JDK21="$(require_jdk21)" || exit 1
info "JDK 21: $JDK21"

if [ -z "${ANDROID_HOME:-}" ] && [ ! -f "$REPO_ROOT/android/local.properties" ]; then
  if SDK_DIR="$(find_android_sdk)"; then
    export ANDROID_HOME="$SDK_DIR"
    info "Android SDK: $ANDROID_HOME"
  fi
fi

APK_SRC="$REPO_ROOT/android/app/build/outputs/apk/debug/app-debug.apk"
DEST_DIR="$OUT_DIR/android"
APK_DEST="$DEST_DIR/app-debug.apk"

mkdir -p "$DEST_DIR" "$GRADLE_HOME" "$ANDROID_USER_HOME_DIR"

cd "$REPO_ROOT"
info "Building web assets (android, AOT minified)"
npm run buildFrontend:android

info "Syncing Capacitor Android project"
npm run sync:android

info "Compiling APK"
cd "$REPO_ROOT/android"
JAVA_HOME="$JDK21" \
  ANDROID_USER_HOME="$ANDROID_USER_HOME_DIR" \
  GRADLE_USER_HOME="$GRADLE_HOME" \
  ./gradlew assembleDebug

[ -f "$APK_SRC" ] || die "APK not found: $APK_SRC"
cp -f "$APK_SRC" "$APK_DEST"

info "APK → ${APK_DEST#"$REPO_ROOT"/}"
ls -lh "$APK_DEST"
