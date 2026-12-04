const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

require('ts-node/register/transpile-only');

const { getStartMinimizedMode, START_MINIMIZED_ARG } = require(
  path.resolve(__dirname, 'start-minimized.ts'),
);

test('the flag is --start-minimized', () => {
  assert.equal(START_MINIMIZED_ARG, '--start-minimized');
});

test('hides the window on macOS (the Dock icon remains)', () => {
  assert.equal(getStartMinimizedMode({ isMac: true }), 'hide');
});

test('minimizes instead of hiding on Windows/Linux, which have no tray (#7282)', () => {
  assert.equal(getStartMinimizedMode({ isMac: false }), 'minimize');
});
