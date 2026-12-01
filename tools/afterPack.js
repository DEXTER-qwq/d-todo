// Post-pack check: verifies the macOS icon copied into every packaged .app.
//
// The icon is generated from build/icon-mac.svg into build/icon.icns by
// tools/generate-mac-icon.js (beforePack) and then copied by electron-builder.
// A stale or mismatched icon has shipped before, so fail the build instead of
// silently publishing the wrong branding.

'use strict';

const { promises: fs } = require('fs');
const { join } = require('path');

const MAC_ICON_SOURCE = join(__dirname, '..', 'build', 'icon.icns');

const verifyPackagedMacIcon = async (context) => {
  const appName = context.packager.appInfo.productFilename;
  const iconPath = join(
    context.appOutDir,
    `${appName}.app`,
    'Contents',
    'Resources',
    'icon.icns',
  );
  const [sourceIcon, packagedIcon] = await Promise.all([
    fs.readFile(MAC_ICON_SOURCE),
    fs.readFile(iconPath),
  ]);
  if (!sourceIcon.equals(packagedIcon)) {
    throw new Error(
      `[afterPack] Packaged macOS icon ${iconPath} does not match ${MAC_ICON_SOURCE}`,
    );
  }

  console.log(`[afterPack] Verified packaged macOS icon matches its source`);
};

async function afterPack(context) {
  if (
    context.electronPlatformName === 'darwin' ||
    context.electronPlatformName === 'mas'
  ) {
    await verifyPackagedMacIcon(context);
  }
}

module.exports = afterPack;
