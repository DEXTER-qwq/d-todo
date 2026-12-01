#!/usr/bin/env bash
# Builds the Android debug APK and copies it into packaging/out/android/.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

JDK21="$(require_jdk21)" || exit 1
info "JDK 21: $JDK21"

APK_SRC="$REPO_ROOT/android/app/build/outputs/apk/fdroid/debug/app-fdroid-debug.apk"
DEST_DIR="$OUT_DIR/android"
APK_DEST="$DEST_DIR/app-fdroid-debug.apk"

mkdir -p "$DEST_DIR" "$GRADLE_HOME" "$ANDROID_USER_HOME_DIR"

cd "$REPO_ROOT"
info "Building web assets (stageWeb, unminified)"
npm run buildFrontend:stageWeb:unminified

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
