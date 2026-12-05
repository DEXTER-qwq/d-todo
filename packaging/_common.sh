#!/usr/bin/env bash
# Shared helpers for the packaging scripts in this folder.
# Sourced by build-android.sh / build-mac-app.sh / build-mac-dmg.sh / build-all.sh.
# shellcheck shell=bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="$SCRIPT_DIR/out"

APP_NAME="d todo"
VERSION="$(node -p 'require(process.argv[1]).version' "${REPO_ROOT}/package.json" 2>/dev/null || echo 0.0.0)"

# Android build caches stay inside the repo (the sandbox blocks ~/.gradle).
GRADLE_HOME="$REPO_ROOT/.tmp/gradle-home"
ANDROID_USER_HOME_DIR="$REPO_ROOT/.tmp/android-home"

info() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[!]\033[0m %s\n' "$*"; }
die() {
  printf '\033[1;31m[x]\033[0m %s\n' "$*" >&2
  exit 1
}

# Prints the path of a JDK 21 home, or returns 1.
#
# Android needs exactly JDK 21: the Capacitor modules pin `jvmToolchain(21)`,
# so running Gradle on JDK 24 or 17 alone fails with
# "Cannot find a Java installation ... {languageVersion=21}".
find_jdk21() {
  local candidates=()
  local d

  # Repo-local JDK (created by setup note in README) — searched first.
  while IFS= read -r d; do
    [ -n "$d" ] && candidates+=("$d")
  done < <(find "$REPO_ROOT/.tmp/jdk21" -maxdepth 4 -type d -name Home 2>/dev/null || true)

  [ -n "${JAVA_HOME:-}" ] && candidates+=("$JAVA_HOME")
  candidates+=(
    /opt/homebrew/opt/openjdk@21
    /opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
  )
  for d in /Library/Java/JavaVirtualMachines/*/Contents/Home; do
    [ -d "$d" ] && candidates+=("$d")
  done

  for d in "${candidates[@]}"; do
    [ -x "$d/bin/java" ] || continue
    if "$d/bin/java" -version 2>&1 | head -1 | grep -q '"21\.'; then
      printf '%s\n' "$d"
      return 0
    fi
  done
  return 1
}

find_android_sdk() {
  local candidates=()
  [ -n "${ANDROID_HOME:-}" ] && candidates+=("$ANDROID_HOME")
  [ -n "${ANDROID_SDK_ROOT:-}" ] && candidates+=("$ANDROID_SDK_ROOT")
  candidates+=(
    /opt/homebrew/share/android-commandlinetools
    "$HOME/Library/Android/sdk"
    "$HOME/Android/Sdk"
  )
  local d
  for d in "${candidates[@]}"; do
    [ -d "$d/platforms" ] && {
      printf '%s\n' "$d"
      return 0
    }
  done
  return 1
}

require_jdk21() {
  local jdk
  if jdk="$(find_jdk21)"; then
    printf '%s\n' "$jdk"
    return 0
  fi

  cat >&2 <<'EOM'
[x] 找不到 JDK 21。

    Android 构建必须用 JDK 21（Capacitor 模块固定了 jvmToolchain(21)）。
    系统只有 17 / 24 时会报:
      Cannot find a Java installation ... matching: {languageVersion=21 ...}

    任选一种方式提供 JDK 21：
      1) brew install openjdk@21
      2) 解压到仓库内：.tmp/jdk21/<jdk-21.x>/Contents/Home
      3) 用 JAVA_HOME 指向 JDK 21 后再运行本脚本

    国内直连 Adoptium 的 GitHub Release 经常超时，可用清华镜像：
      https://mirrors.tuna.tsinghua.edu.cn/Adoptium/21/jdk/aarch64/mac/
EOM
  return 1
}

# Electron's own download and electron-builder's helper binaries come from
# GitHub Releases, which are unreliable/blocked here. Point them at the local
# Electron dist / the npmmirror mirror and keep every cache inside the repo
# (the sandbox blocks ~/Library/Caches).
export ELECTRON_BUILDER_CACHE="$REPO_ROOT/.tmp/electron-builder-cache"
export ELECTRON_MIRROR="${ELECTRON_MIRROR:-https://registry.npmmirror.com/-/binary/electron/}"
export ELECTRON_BUILDER_BINARIES_MIRROR="${ELECTRON_BUILDER_BINARIES_MIRROR:-https://registry.npmmirror.com/-/binary/electron-builder-binaries/}"

MAC_APP_NAME="$APP_NAME.app"
MAC_APP_SRC="$REPO_ROOT/.tmp/app-builds/mac-arm64/$MAC_APP_NAME"
