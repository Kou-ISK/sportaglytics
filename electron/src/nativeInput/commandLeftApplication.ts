import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { createCommandLeftMain } from './commandLeftMain';
import { registerCommandLeftIpc } from './commandLeftIpc';
import { loadSignedCommandLeftMonitor } from './commandLeftStartup';

/** Missing or unauthenticated addons leave the existing DOM key path intact. */
export const registerCommandLeftApplication = (): (() => void) | undefined => {
  if (!app.isPackaged || process.platform !== 'darwin' || process.arch !== 'arm64') return;
  let quitting = false;
  // The launcher cannot arm native gestures. Install the validated IPC
  // endpoint immediately but only start signature checks once a package
  // actually binds. Every window waits on the same authenticated monitor.
  let activate!: () => void;
  const bound = new Promise<void>((resolve) => { activate = resolve; });
  let input: ReturnType<typeof createCommandLeftMain> | null = null;
  app.once('will-quit', () => {
    quitting = true;
    activate();
    input?.dispose();
  });
  const startup = Promise.all([app.whenReady(), bound]).then(async () => {
    if (quitting) return null;
    const monitor = await loadSignedCommandLeftMonitor(process.resourcesPath, path.join(app.getPath('userData'), 'native-preview'));
    if (quitting) return null;
    const candidate = createCommandLeftMain(monitor, () => BrowserWindow.getFocusedWindow());
    if (!candidate.start()) { candidate.dispose(); return null; }
    if (quitting) { candidate.dispose(); return null; }
    input = candidate;
    return candidate;
  }).catch(() => null); // The ordinary keyboard path remains active.
  try {
    registerCommandLeftIpc(startup);
    return activate;
  } catch {
    // A partially registered endpoint must never wait forever or load code.
    quitting = true;
    activate();
    return undefined;
  }
};
