import { initIpcInterfaces } from './ipc-handler';
import electronLog, { log, warn } from 'electron-log/main';
import {
  App,
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  powerMonitor,
  session,
} from 'electron';
import { initDebug } from './debug';
import { IPC } from './shared-with-frontend/ipc-events.const';
import { initBackupAdapter } from './backup';
import { initLauncherShortcuts } from './launcher-shortcuts';
import { quitApp, showOrFocus } from './various-shared';
import { closeWinAndQuit, createWindow, getIsAppReady } from './main-window';
import {
  initializeProtocolHandling,
  processPendingProtocolUrls,
} from './protocol-handler';
import { getIsQuiting } from './shared-state';
import { initPowerMonitorHandlers } from './power-monitor-handlers';
import { START_MINIMIZED_ARG } from './start-minimized';

const ICONS_FOLDER = __dirname + '/assets/icons/';
const IS_MAC = process.platform === 'darwin';
const IS_DEV = process.env.NODE_ENV === 'DEV';

let isShowDevTools: boolean = IS_DEV;
let customUrl: string;
let isStartMinimized = false;

if (IS_DEV) {
  log('Starting in DEV Mode!!!');
}

const appIN: App = app;

let mainWin: BrowserWindow;

export const startApp = (): void => {
  // Initialize protocol handling (registers second-instance listener for URL forwarding)
  initializeProtocolHandling(IS_DEV, app, () => mainWin);

  // LOAD IPC STUFF
  initIpcInterfaces();

  electronLog.initialize();

  // NOTE: needs to be executed before everything else
  process.argv.forEach((val) => {
    if (val && val.includes(START_MINIMIZED_ARG)) {
      isStartMinimized = true;
      log('Start minimized');
    }

    if (val && val.includes('--user-data-dir=')) {
      const customUserDir = val
        .replace('--user-data-dir=', '')
        .trim()
        .replace(/[\/\\]+$/, ''); // Remove trailing slashes
      log('Using custom directory for user data', customUserDir);
      app.setPath('userData', customUserDir);
    }

    if (val && val.includes('--custom-url=')) {
      customUrl = val.replace('--custom-url=', '').trim();
      log('Using custom url', customUrl);
    }

    if (val && val.includes('--dev-tools')) {
      isShowDevTools = true;
    }
  });

  initDebug({ showDevTools: isShowDevTools }, IS_DEV);

  // APP EVENT LISTENERS
  // -------------------

  // Force "regular" activation policy + show the dock icon when running
  // under the screenshot pipeline. Playwright's `_electron.launch` spawns
  // Electron as a child of node, and macOS doesn't always promote child-
  // spawned Electron processes to a full GUI app — the result is a window
  // with no traffic-lights despite `titleBarStyle: 'hiddenInset'`. The
  // installed SP build doesn't hit this because it's launched as an .app
  // bundle. Gating on `SP_SCREENSHOT_MODE=1` so normal users are unaffected.
  if (IS_MAC && process.env.SP_SCREENSHOT_MODE === '1') {
    appIN.on('ready', () => {
      try {
        appIN.setActivationPolicy?.('regular');
      } catch {
        /* setActivationPolicy is macOS-only — guarded above, but swallow */
      }
      try {
        appIN.dock?.show();
      } catch {
        /* dock.show is macOS-only — guarded above, but swallow */
      }
    });
  }

  // Chromium's spellchecker downloads dictionaries from Google
  // (redirector.gvt1.com), which is what #5314 observed in a firewall log and
  // what the "offline-first with zero data collection" promise rules out.
  //
  // Two layers, because they fail differently. This one covers every window on
  // the default session — which is all of them — including any added later, so
  // a new window is safe by default. Each window ALSO sets `spellcheck: false`,
  // which is what still holds if this call is skipped, or if a future window
  // opts into its own session. Must run before the first window is created.
  appIN.on('ready', () => {
    try {
      // `?.` keeps the benign case quiet: a build without Electron's builtin
      // spellchecker has no method and nothing to disable.
      session.defaultSession.setSpellCheckerEnabled?.(false);
    } catch (e) {
      // Anything else reaching here means the call was available and failed, so
      // this layer is off and only the per-window flags are holding — say so
      // rather than swallowing it. Never rethrow: an exception escaping
      // `emit('ready')` skips every window-creating listener registered after
      // this one and `uncaughtException` exits 333, i.e. no app at all over a
      // dictionary fetch.
      warn('Could not disable the session spellchecker (#5314)', e);
    }
  });
  appIN.on('ready', () => createMainWin());
  appIN.on('ready', () => initBackupAdapter());
  appIN.on('ready', () => initLauncherShortcuts(appIN, () => mainWin));

  appIN.on('activate', () => {
    // On OS X it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (mainWin === null) {
      createMainWin();
    } else {
      showApp();
    }
  });

  appIN.on('ready', () => {
    initPowerMonitorHandlers(powerMonitor, () => mainWin);
  });

  appIN.on('will-quit', () => {
    // un-register all shortcuts.
    globalShortcut.unregisterAll();
    // Safe to remove IPC listeners here: all windows are closed and before-close
    // IPC flows (sync, finish-day) are guaranteed to have completed.
    ipcMain.removeAllListeners();
  });

  appIN.on('before-quit', (event) => {
    log('App before-quit: isQuiting=', getIsQuiting());
    if (!getIsQuiting()) {
      // Native quit path (Cmd+Q, Dock > Quit on macOS): app.quit() was called
      // by the OS without going through quitApp(), so isQuiting was never set.
      // Prevent the immediate quit and delegate to the window close handler,
      // which manages the before-close callback flow (sync, finish-day, etc.)
      // and sets isQuiting=true before re-quitting.
      event.preventDefault();
      closeWinAndQuit(quitApp);
      return;
    }
    // isQuiting=true: all before-close IPC work is complete — safe to clean up.
    if (global.gc) {
      global.gc();
    }
  });

  appIN.on('window-all-closed', () => {
    log('Quit after all windows being closed');
    // Force quit the app
    app.quit();

    // If app doesn't quit within 2 seconds, force exit
    setTimeout(() => {
      log('Force exiting app as it did not quit properly');
      app.exit(0);
    }, 2000);
  });
  process.on('uncaughtException', (err) => {
    console.log(err);
    process.exit(333);
  });

  // AUTO-UPDATER
  // ------------
  // appIN.on('ready', () => {
  //  // init auto-updates
  //  log.info('INIT AUTO UPDATES');
  //  // log.info(autoUpdater.getFeedURL());
  //  autoUpdater.logger = log;
  //  autoUpdater.logger.transports.file.level = 'info';
  //  autoUpdater.checkForUpdatesAndNotify();
  // });
  //
  // autoUpdater.on('update-downloaded', (ev, info) => {
  //  log(ev);
  //  // Wait 5 seconds, then quit and install
  //  // In your application, you don't need to wait 5 seconds.
  //  // You could call autoUpdater.quitAndInstall(); immediately
  //  setTimeout(function() {
  //    autoUpdater.quitAndInstall();
  //  }, 5000)
  // });

  // HELPER FUNCTIONS
  // ----------------
  // eslint-disable-next-line prefer-arrow/prefer-arrow-functions
  async function createMainWin(): Promise<void> {
    mainWin = await createWindow({
      app,
      IS_DEV,
      ICONS_FOLDER,
      quitApp,
      customUrl,
      isStartMinimized,
    });

    // Process pending protocol URLs once the renderer has fully booted
    // (signaled via IPC.APP_READY, which Angular init fires) rather than
    // guessing with a fixed timer — cold-start boot time varies with
    // machine load and OS disk caching, and a URL delivered before the
    // renderer subscribes would otherwise race app startup.
    const win = mainWin;
    if (getIsAppReady()) {
      processPendingProtocolUrls(win);
    } else {
      ipcMain.once(IPC.APP_READY, () => processPendingProtocolUrls(win));
    }
  }

  // eslint-disable-next-line prefer-arrow/prefer-arrow-functions
  function showApp(): void {
    showOrFocus(mainWin);
  }

  // required for graceful closing
  // @see: https://github.com/electron/electron/issues/5708
  process.on('exit', () => {
    setTimeout(() => {
      log('Quit after process exit');
      app.quit();
    }, 100);
  });
};
