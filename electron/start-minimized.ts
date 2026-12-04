// `--start-minimized` starts the app without showing the main window, e.g. when
// it is launched at login (#1865, #3757).
//
// The window only stays hidden when the user can get it back. macOS keeps the
// Dock icon after hide(), so hiding is safe there. Windows/Linux have no tray
// icon in this fork, so a hidden window would be unreachable (#7282); minimize
// instead and keep its taskbar entry.
export const START_MINIMIZED_ARG = '--start-minimized';

export type StartMinimizedMode = 'hide' | 'minimize';

export const getStartMinimizedMode = ({
  isMac,
}: {
  isMac: boolean;
}): StartMinimizedMode => (isMac ? 'hide' : 'minimize');
