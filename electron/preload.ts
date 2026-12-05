import { ipcRenderer, webFrame, contextBridge, webUtils } from 'electron';
import { ElectronAPI } from './electronAPI.d';
import { IS_GNOME_DESKTOP, IS_GNOME_WAYLAND } from './common.const';
import { IPCEventValue } from './shared-with-frontend/ipc-events.const';
import {
  getDistChannel,
  ElectronDistChannel,
} from './shared-with-frontend/get-dist-channel';
import { LocalBackupMeta } from '../src/app/imex/local-backup/local-backup.model';
import { toPayloadOnlyIpcListener } from './shared-with-frontend/preload-api';

const _send: (channel: IPCEventValue, ...args: unknown[]) => void = (channel, ...args) =>
  ipcRenderer.send(channel, ...args);
const _invoke: (channel: IPCEventValue, ...args: unknown[]) => Promise<unknown> = (
  channel,
  ...args
) => ipcRenderer.invoke(channel, ...args);

const ea: ElectronAPI = {
  on: (channel: string, listener: (...args: unknown[]) => void) => {
    // NOTE: there is no proper way to unsubscribe apart from unsubscribing all
    ipcRenderer.on(channel, toPayloadOnlyIpcListener(listener));
  },
  // SYNC
  // ----
  getDistChannel: (): ElectronDistChannel | null => getDistChannel(),

  // INVOKE
  // ------
  getUserDataPath: () => _invoke('GET_PATH', 'userData') as Promise<string>,
  getBackupPath: () => _invoke('GET_BACKUP_PATH') as Promise<string>,
  checkBackupAvailable: () =>
    _invoke('BACKUP_IS_AVAILABLE') as Promise<false | LocalBackupMeta>,
  listBackups: () => _invoke('BACKUP_LIST') as Promise<LocalBackupMeta[]>,
  loadBackupData: (backupPath) =>
    _invoke('BACKUP_LOAD_DATA', backupPath) as Promise<string>,

  showOpenDialog: (options: {
    properties: string[];
    title?: string;
    defaultPath?: string;
    filters?: { name: string; extensions: string[] }[];
  }) => _invoke('SHOW_OPEN_DIALOG', options) as Promise<string[] | undefined>,

  imagePickAndImport: () =>
    _invoke('IMAGE_PICK_AND_IMPORT') as Promise<
      | {
          id: string;
          mimeType: string;
        }
      | null
      | Error
    >,
  imageCacheGetDataUrl: (id: string) =>
    _invoke('IMAGE_CACHE_GET_DATA_URL', id) as Promise<string | null>,
  // STANDARD
  // --------
  setZoomFactor: (zoomFactor: number) => {
    webFrame.setZoomFactor(zoomFactor);
  },
  getZoomFactor: () => webFrame.getZoomFactor(),
  isLinux: () => process.platform === 'linux',
  isGnomeDesktop: () => IS_GNOME_DESKTOP,
  isGnomeWayland: () => IS_GNOME_WAYLAND,
  isMacOS: () => process.platform === 'darwin',
  isAppleSilicon: () => process.platform === 'darwin' && process.arch === 'arm64',
  isSnap: () => process && process.env && !!process.env.SNAP,
  isFlatpak: () => process && process.env && !!process.env.FLATPAK_ID,

  // CLIPBOARD IMAGES
  // ----------------
  saveClipboardImage: (
    basePath: string,
    fileName: string,
    base64Data: string,
    mimeType: string,
  ) =>
    _invoke('CLIPBOARD_IMAGE_SAVE', {
      basePath,
      fileName,
      base64Data,
      mimeType,
    }) as Promise<string>,

  loadClipboardImage: (basePath: string, imageId: string) =>
    _invoke('CLIPBOARD_IMAGE_LOAD', { basePath, imageId }) as Promise<{
      base64: string;
      mimeType: string;
    } | null>,

  deleteClipboardImage: (basePath: string, imageId: string) =>
    _invoke('CLIPBOARD_IMAGE_DELETE', { basePath, imageId }) as Promise<boolean>,

  listClipboardImages: (basePath: string) =>
    _invoke('CLIPBOARD_IMAGE_LIST', { basePath }) as Promise<
      { id: string; mimeType: string; createdAt: number; size: number }[]
    >,

  getClipboardImagePath: (basePath: string, imageId: string) =>
    _invoke('CLIPBOARD_IMAGE_GET_PATH', { basePath, imageId }) as Promise<string | null>,

  getClipboardFilePaths: () => _invoke('CLIPBOARD_GET_FILE_PATHS') as Promise<string[]>,

  copyClipboardImageFile: (basePath: string, filePath: string) =>
    _invoke('CLIPBOARD_COPY_IMAGE_FILE', {
      basePath,
      filePath,
    }) as Promise<{
      id: string;
      mimeType: string;
      size: number;
      createdAt: number;
    } | null>,

  readClipboardImage: (basePath: string) =>
    _invoke('CLIPBOARD_READ_IMAGE', { basePath }) as Promise<{
      id: string;
      mimeType: string;
      size: number;
      createdAt: number;
    } | null>,

  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch (error) {
      console.error('[CLIPBOARD] Error getting path for file:', error);
      return null;
    }
  },

  // SEND
  // ----
  flashFrame: () => _send('FLASH_FRAME'),
  showOrFocus: (opts?: { isReminder?: boolean }) => _send('SHOW_OR_FOCUS', opts),
  shutdownNow: () => _send('SHUTDOWN_NOW'),
  reloadMainWin: () => _send('RELOAD_MAIN_WIN'),
  openDevTools: () => _send('OPEN_DEV_TOOLS'),
  showEmojiPanel: () => _send('SHOW_EMOJI_PANEL'),
  informAboutAppReady: () => _send('APP_READY'),

  openPath: (path: string) => _send('OPEN_PATH', path),
  openExternalUrl: (url: string) => _send('OPEN_EXTERNAL', url),
  scheduleRegisterBeforeClose: (id) => _send('REGISTER_BEFORE_CLOSE', { id }),
  unscheduleRegisterBeforeClose: (id) => _send('UNREGISTER_BEFORE_CLOSE', { id }),
  setDoneRegisterBeforeClose: (id) => _send('BEFORE_CLOSE_DONE', { id }),

  setDueTaskBadge: (count, iconDataUrl) =>
    _send('SET_DUE_TASK_BADGE', count, iconDataUrl),

  sendAppSettingsToElectron: (globalCfg) =>
    _send('TRANSFER_SETTINGS_TO_ELECTRON', globalCfg),
  sendSettingsUpdate: (globalCfg) => _send('UPDATE_SETTINGS', globalCfg),
  registerGlobalShortcuts: (keyboardCfg) =>
    _send('REGISTER_GLOBAL_SHORTCUTS', keyboardCfg),

  backupAppData: (appData) => _invoke('BACKUP', appData) as Promise<void>,
};

// Expose ea to window for ipc-event.ts using contextBridge for context isolation
contextBridge.exposeInMainWorld('ea', ea);
