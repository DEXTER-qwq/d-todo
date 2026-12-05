import { app, dialog, ipcMain, shell } from 'electron';
import { error } from 'electron-log/main';
import { IPC } from '../shared-with-frontend/ipc-events.const';
import { isExternalUrlSchemeAllowed } from '../shared-with-frontend/is-external-url-allowed';
import { isLocalFileUrl, openLocalPath } from '../open-url';
import { getWin } from '../main-window';
import { getImageDataUrl, importImage } from '../image-cache';
import { createSafeIpcError, getSafeErrorMeta } from '../safe-ipc-error';

export const initSystemIpc = (): void => {
  ipcMain.on(IPC.OPEN_PATH, (ev, path: string) => {
    openLocalPath(path);
  });
  ipcMain.on(IPC.OPEN_EXTERNAL, (ev, url: string) => {
    if (!isExternalUrlSchemeAllowed(url)) {
      return;
    }
    if (isLocalFileUrl(url)) {
      openLocalPath(url);
      return;
    }
    shell.openExternal(url);
  });

  ipcMain.on(
    IPC.SHOW_EMOJI_PANEL,
    () => app.isEmojiPanelSupported() && app.showEmojiPanel(),
  );

  ipcMain.handle(
    IPC.IMAGE_PICK_AND_IMPORT,
    async (): Promise<{ id: string; mimeType: string } | null | Error> => {
      try {
        const { canceled, filePaths } = (await dialog.showOpenDialog(getWin(), {
          title: 'Select image',
          buttonLabel: 'Select',
          properties: ['openFile'],
          filters: [
            {
              name: 'Images',
              extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif'],
            },
          ],
        })) as unknown as { canceled: boolean; filePaths: string[] };
        if (canceled || !filePaths[0]) {
          return null;
        }
        const imported = await importImage(filePaths[0]);
        if (!imported) {
          throw new Error('Selected image could not be imported');
        }
        return imported;
      } catch (e) {
        error('Image pick-and-import failed', getSafeErrorMeta(e));
        return createSafeIpcError(IPC.IMAGE_PICK_AND_IMPORT, e);
      }
    },
  );

  ipcMain.handle(
    IPC.IMAGE_CACHE_GET_DATA_URL,
    async (_, id: string): Promise<string | null> => {
      return getImageDataUrl(id);
    },
  );

  ipcMain.handle(
    IPC.SHOW_OPEN_DIALOG,
    async (
      _,
      options: {
        properties: string[];
        title?: string;
        defaultPath?: string;
        filters?: { name: string; extensions: string[] }[];
      },
    ): Promise<string[] | undefined> => {
      const { canceled, filePaths } = (await dialog.showOpenDialog(getWin(), {
        title: options.title || 'Select folder',
        buttonLabel: 'Select',
        properties: options.properties as any,
        defaultPath: options.defaultPath,
        filters: options.filters,
      })) as unknown as { canceled: boolean; filePaths: string[] };
      if (canceled) {
        return undefined;
      }
      return filePaths;
    },
  );
};
