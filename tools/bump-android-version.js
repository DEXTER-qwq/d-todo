const fs = require('fs');
const path = require('path');

const packageJson = require('../package.json');
const version = packageJson.version;

const parseVersionCode = (ver) => {
  const match = ver.match(/^(\d+)\.(\d+)\.(\d+)(?:-(?:rc|beta|alpha)\.?(\d+))?/);
  if (!match) {
    throw new Error(`Unsupported version format: ${ver}`);
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const pre = match[4] !== undefined ? Number(match[4]) : 9000;
  return major * 100000000 + minor * 1000000 + patch * 10000 + pre;
};

const versionCode = parseVersionCode(version);
const gradleFilePath = path.join(__dirname, '..', 'android', 'app', 'build.gradle');
let gradleFileContent = fs.readFileSync(gradleFilePath, 'utf8');

gradleFileContent = gradleFileContent.replace(
  /versionCode (\d|_)+/g,
  `versionCode ${versionCode}`,
);
gradleFileContent = gradleFileContent.replace(
  /versionName "[^"]+"/g,
  `versionName "${version}"`,
);

fs.writeFileSync(gradleFilePath, gradleFileContent, 'utf8');
console.log(`Updated build.gradle to version ${version} (versionCode ${versionCode})`);
