#!/usr/bin/env bash
# Builds the macOS .app bundle (arm64) and copies it into packaging/out/mac/.
# Uses the Electron already installed in node_modules, so nothing is downloaded
# from GitHub Releases.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

DEST_DIR="$OUT_DIR/mac"
DEST_APP="$DEST_DIR/$MAC_APP_NAME"

mkdir -p "$DEST_DIR" "$ELECTRON_BUILDER_CACHE"

cd "$REPO_ROOT"
info "Building web assets (stage)"
npm run buildFrontend:stage:es6

info "Compiling Electron main/preload"
npm run electron:build

if [ ! -d "$REPO_ROOT/node_modules/electron/dist" ]; then
  info "Electron binary missing; downloading via ELECTRON_MIRROR"
  node "$REPO_ROOT/node_modules/electron/install.js"
fi

info "Packaging .app (electronDist = node_modules/electron/dist)"
npx electron-builder \
  --mac \
  --arm64 \
  --dir \
  --config.electronDist=node_modules/electron/dist \
  --publish never

[ -d "$MAC_APP_SRC" ] || die "App bundle not found: $MAC_APP_SRC"

info "Signing (ad-hoc)"
codesign --force --deep -s - "$MAC_APP_SRC"

rm -rf "$DEST_APP"
ditto "$MAC_APP_SRC" "$DEST_APP"
codesign --verify --deep "$DEST_APP"

info "App → ${DEST_APP#"$REPO_ROOT"/}"
du -sh "$DEST_APP"
