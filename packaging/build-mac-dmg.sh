#!/usr/bin/env bash
# Builds the signed .app (via build-mac-app.sh) and wraps it in a DMG in
# packaging/out/mac/.
#
# Creating the disk image calls macOS `hdiutil`, which needs full disk access.
# In the DSH sandbox run this script with the wider sandbox mode; a normal
# terminal session is fine.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/_common.sh"

SKIP_APP_BUILD=0
if [ "${1:-}" = "--skip-app-build" ]; then
  SKIP_APP_BUILD=1
fi

if [ "$SKIP_APP_BUILD" != "1" ]; then
  bash "$SCRIPT_DIR/build-mac-app.sh"
fi

DEST_APP="$OUT_DIR/mac/$MAC_APP_NAME"
STAGING="$REPO_ROOT/.tmp/dmg-staging"
DMG_PATH="$OUT_DIR/mac/d-todo-$VERSION-arm64.dmg"

[ -d "$DEST_APP" ] || die "App bundle not found: $DEST_APP"
command -v hdiutil >/dev/null 2>&1 || die "hdiutil not found (macOS only)"

cleanup_staging() {
  rm -rf "$STAGING"
}
trap cleanup_staging EXIT

info "Staging DMG contents"
rm -rf "$STAGING"
mkdir -p "$STAGING"
ditto "$DEST_APP" "$STAGING/$MAC_APP_NAME"
ln -s /Applications "$STAGING/Applications"

info "Creating DMG"
rm -f "$DMG_PATH"
hdiutil create \
  -volname "$APP_NAME" \
  -srcfolder "$STAGING" \
  -ov \
  -format UDZO \
  "$DMG_PATH"

info "DMG → ${DMG_PATH#"$REPO_ROOT"/}"
ls -lh "$DMG_PATH"
