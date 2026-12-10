import type { IpcRenderer } from 'electron';
import type { IElectronAPI } from '../../../src/renderer';
import type { RegisterListener } from './listenerStore';

export type AppBridgeMenuKeys =
  | 'onExportTimeline'
  | 'onImportTimeline'
  | 'onCodingModeChange'
  | 'onOpenCodeWindowFile'
  | 'onCreateCodeWindowFile'
  | 'onCreateVideoPackage'
  | 'onOpenPackage'
  | 'onOpenRecentPackage'
  | 'updateRecentPackages';

export const createAppBridgeMenuApi = (
  ipcRenderer: IpcRenderer,
  registerListener: RegisterListener,
): Pick<IElectronAPI, AppBridgeMenuKeys> => {
  return {
    onExportTimeline: (callback: (format: string) => void) =>
      registerListener('menu-export-timeline', (format: unknown) => {
        if (typeof format !== 'string') {
          return;
        }
        callback(format);
      }),
    onImportTimeline: (callback: () => void) =>
      registerListener('menu-import-timeline', () => {
        callback();
      }),
    onCodingModeChange: (callback: (mode: 'code' | 'label') => void) =>
      registerListener('menu-coding-mode', (mode: unknown) => {
        if (mode !== 'code' && mode !== 'label') {
          return;
        }
        callback(mode);
      }),
    onOpenCodeWindowFile: (callback: () => void) =>
      registerListener('menu-open-code-window-file', () => {
        callback();
      }),
    onCreateCodeWindowFile: (callback: (template?: 'lineout' | 'scrum') => void) =>
      registerListener('menu-create-code-window-file', (template: unknown) => {
        if (template === 'lineout' || template === 'scrum') callback(template);
        else if (template === undefined) callback();
      }),
    onCreateVideoPackage: (callback: () => void) =>
      registerListener('menu-create-video-package', () => {
        callback();
      }),
    onOpenPackage: (callback: () => void) =>
      registerListener('menu-open-package', () => {
        callback();
      }),
    onOpenRecentPackage: (callback: (path: string) => void) =>
      registerListener('menu-open-recent-package', (path: unknown) => {
        if (typeof path !== 'string') {
          return;
        }
        callback(path);
      }),
    updateRecentPackages: (paths: string[]) => {
      ipcRenderer.send('recent-packages:update', paths);
    },
  };
};
