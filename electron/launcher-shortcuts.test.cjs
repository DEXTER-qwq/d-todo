const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');

require('ts-node/register/transpile-only');

const modulePath = path.resolve(__dirname, 'launcher-shortcuts.ts');
const originalModuleLoad = Module._load;
const originalPlatformDescriptor = Object.getOwnPropertyDescriptor(process, 'platform');

let openedUrls;

const loadModule = (platform) => {
  Object.defineProperty(process, 'platform', { configurable: true, value: platform });
  openedUrls = [];
  delete require.cache[modulePath];
  Module._load = function patchedLoad(request, parent, isMain) {
    if (request === 'electron') {
      return { Menu: { buildFromTemplate: (template) => ({ template }) } };
    }
    if (request === './protocol-handler') {
      return {
        PROTOCOL_PREFIX: 'superproductivity://',
        processProtocolUrl: (url, win) => openedUrls.push({ url, win }),
      };
    }
    return originalModuleLoad.call(this, request, parent, isMain);
  };
  try {
    return require(modulePath);
  } finally {
    Module._load = originalModuleLoad;
  }
};

const makeApp = () => {
  const app = { dockMenu: null };
  app.dock = { setMenu: (menu) => (app.dockMenu = menu) };
  return app;
};

test.afterEach(() => {
  Object.defineProperty(process, 'platform', originalPlatformDescriptor);
});

test('macOS dock menu opens New task, Today and Inbox through the protocol handler', () => {
  const { initLauncherShortcuts } = loadModule('darwin');
  const app = makeApp();
  const win = {};

  initLauncherShortcuts(app, () => win);
  app.dockMenu.template.forEach((item) => item.click());

  assert.deepEqual(
    app.dockMenu.template.map((item) => item.label),
    ['New task', 'Today', 'Inbox'],
  );
  assert.deepEqual(openedUrls, [
    { url: 'superproductivity://add-task', win },
    { url: 'superproductivity://today', win },
    { url: 'superproductivity://inbox', win },
  ]);
});
