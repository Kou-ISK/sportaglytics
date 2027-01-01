import { globalShortcut, type BrowserWindow } from 'electron';
import type { HotkeyConfig } from '../../src/types/settings/coreTypes';
import { createPlaylistWindow } from './playlistWindow';

// Only the playlist accelerator is process-wide. The other shortcuts belong
// to the renderer. Keep the first live owner when another main window opens.
const owners = new Set<BrowserWindow>();
let registered: { key: string; active: boolean } | undefined;

function releasePlaylistKey() {
  if (!registered) return;
  registered.active = false;
  try {
    globalShortcut.unregister(registered.key);
    registered = undefined;
  } catch {
    // Do not claim a replacement or clear another module's accelerators.
    console.warn('Failed to unregister playlist hotkey');
  }
}

export const registerShortcuts = (
  mainWindow: BrowserWindow,
  hotkeys: HotkeyConfig[],
): void => {
  if (mainWindow.isDestroyed()) return;
  if (!owners.has(mainWindow)) {
    owners.add(mainWindow);
    // A blocked close (unsaved timeline or live capture) keeps ownership.
    // On macOS the process may stay open after its last window is closed.
    mainWindow.once('closed', () => {
      owners.delete(mainWindow);
      if (!owners.size) releasePlaylistKey();
    });
  }
  const config = hotkeys?.find((h) => h.id === 'openPlaylist');
  const key =
    hotkeys?.length && !config?.disabled
      ? config?.key || 'CmdOrCtrl+Shift+P'
      : undefined;
  if (registered?.active && registered.key === key) return;
  releasePlaylistKey();
  if (registered || !key) return;
  try {
    const binding = { key, active: true };
    const acquired = globalShortcut.register(key, () => {
      if (!binding.active || registered !== binding) return;
      for (const owner of owners) {
        if (owner.isDestroyed()) continue;
        createPlaylistWindow(undefined, owner);
        return;
      }
    });
    if (acquired) registered = binding;
  } catch {
    console.warn('Failed to register playlist hotkey');
  }
};
