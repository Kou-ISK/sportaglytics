import type { IpcRenderer } from 'electron';
import type { IElectronAPI } from '../../../src/renderer';

type CodeWindowBridgeKeys = 'codeWindow';

export const createCodeWindowBridge = (
  ipcRenderer: IpcRenderer,
): Pick<IElectronAPI, CodeWindowBridgeKeys> => {
  const codeWindowBridge = {
    codeWindow: {
      saveFile: async (
        codeWindow: unknown,
        filePath?: string,
        protectedPaths?: string[],
      ): Promise<string | null> => {
        return await ipcRenderer.invoke(
          'code-window:save-file',
          codeWindow,
          filePath,
          ...(protectedPaths?.length ? [protectedPaths] : []),
        );
      },
      loadFile: async (
        filePath?: string,
        activeWorkingPath?: string|string[],
        purpose?: 'palette',
      ): Promise<{
        codeWindow: unknown;
        filePath: string;
        nativeSource?: boolean;
      } | null> => {
        return purpose === 'palette'
          ? ipcRenderer.invoke('code-window:load-file', undefined, undefined, 'palette')
          : activeWorkingPath
          ? ipcRenderer.invoke(
              'code-window:load-file',
              filePath,
              activeWorkingPath,
            )
          : ipcRenderer.invoke('code-window:load-file', filePath);
      },
      onExternalOpen: (callback: (filePath: string) => void) => {
        const wrapped = (_: unknown, path: string) => callback(path);
        ipcRenderer.on('open-code-window-file', wrapped);
        return () =>
          ipcRenderer.removeListener('open-code-window-file', wrapped);
      },
      peekExternalOpen: async (): Promise<string | null> => {
        return await ipcRenderer.invoke('code-window:peek-external-open');
      },
      consumeExternalOpen: async (
        expectedPath?: string,
      ): Promise<string | null> => {
        return await ipcRenderer.invoke(
          'code-window:consume-external-open',
          expectedPath,
        );
      },
    },
  } satisfies Pick<IElectronAPI, CodeWindowBridgeKeys>;

  return codeWindowBridge;
};
