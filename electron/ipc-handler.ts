import {
  initAppControlIpc,
  initAppDataIpc,
  initGlobalShortcutsIpc,
  initSystemIpc,
} from './ipc-handlers';
import { initClipboardImageHandlers } from './clipboard-image-handler';

export const initIpcInterfaces = (): void => {
  initAppDataIpc();
  initAppControlIpc();
  initSystemIpc();
  initGlobalShortcutsIpc();
  initClipboardImageHandlers();
};
