import { App, BrowserWindow, Menu } from 'electron';
import { PROTOCOL_PREFIX, processProtocolUrl } from './protocol-handler';

const SHORTCUTS = [
  { title: 'New task', url: `${PROTOCOL_PREFIX}add-task` },
  { title: 'Today', url: `${PROTOCOL_PREFIX}today` },
  { title: 'Inbox', url: `${PROTOCOL_PREFIX}inbox` },
];

export const initLauncherShortcuts = (
  app: App,
  getMainWindow: () => BrowserWindow | null,
): void => {
  if (process.platform === 'darwin') {
    app.dock?.setMenu(
      Menu.buildFromTemplate(
        SHORTCUTS.map(({ title, url }) => ({
          label: title,
          click: () => processProtocolUrl(url, getMainWindow()),
        })),
      ),
    );
  }
};
