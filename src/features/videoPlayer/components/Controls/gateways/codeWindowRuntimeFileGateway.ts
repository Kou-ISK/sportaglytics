import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';

type CodeWindowFilePayload = {
  version: 1 | 2 | 3;
  layout: CodeWindowLayout;
};

export interface RuntimeCodeWindowFile {
  layout: CodeWindowLayout;
  filePath: string;
}

const getCodeWindowApi = () => globalThis.window.electronAPI?.codeWindow;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const scriptKeys = ['scriptIdentifier', 'scriptSource'] as const;

const hasScriptMetadata = (button: Record<string, unknown>): boolean =>
  scriptKeys.some((key) => Object.hasOwn(button, key));

const validScriptButton = (button: unknown): boolean =>
  isRecord(button) &&
  typeof button.id === 'string' &&
  button.id.trim().length > 0 &&
  (button.type === 'action' || button.type === 'label') &&
  typeof button.name === 'string' &&
  button.name.trim().length > 0 &&
  typeof button.x === 'number' &&
  Number.isFinite(button.x) &&
  typeof button.y === 'number' &&
  Number.isFinite(button.y) &&
  typeof button.width === 'number' &&
  Number.isFinite(button.width) &&
  button.width > 0 &&
  typeof button.height === 'number' &&
  Number.isFinite(button.height) &&
  button.height > 0 &&
  scriptKeys.every(
    (key) =>
      !Object.hasOwn(button, key) ||
      (typeof button[key] === 'string' && button[key].length > 0),
  );

export const isCodeWindowFilePayload = (
  value: unknown,
): value is CodeWindowFilePayload => {
  return (
    isRecord(value) &&
    (value.version === 1 || value.version === 2 || value.version === 3) &&
    isRecord(value.layout) &&
    typeof value.layout.id === 'string' &&
    typeof value.layout.name === 'string' &&
    typeof value.layout.canvasWidth === 'number' &&
    typeof value.layout.canvasHeight === 'number' &&
    Array.isArray(value.layout.buttons) &&
    (value.version === 3
      ? value.layout.buttons.every(validScriptButton) &&
        new Set(value.layout.buttons.map((button: { id: string }) => button.id))
          .size === value.layout.buttons.length
      : !value.layout.buttons.some(
          (button: unknown) => isRecord(button) && hasScriptMetadata(button),
        ))
  );
};

export const loadRuntimeCodeWindowFile = async (
  filePath: string,
): Promise<RuntimeCodeWindowFile | null> => {
  const api = getCodeWindowApi();
  if (!api?.loadFile) {
    return null;
  }

  try {
    const result = await api.loadFile(filePath);
    if (!result || !isCodeWindowFilePayload(result.codeWindow)) {
      return null;
    }
    return {
      layout: result.codeWindow.layout,
      filePath: result.filePath,
    };
  } catch (error: unknown) {
    console.debug('[codeWindowRuntimeFileGateway] load failed', error);
    return null;
  }
};

export const chooseRuntimeCodeWindowFile =
  async (): Promise<RuntimeCodeWindowFile | null> => {
    const api = getCodeWindowApi();
    if (!api?.loadFile) {
      return null;
    }

    try {
      const result = await api.loadFile();
      if (!result || !isCodeWindowFilePayload(result.codeWindow)) {
        return null;
      }
      return {
        layout: result.codeWindow.layout,
        filePath: result.filePath,
      };
    } catch (error: unknown) {
      console.debug('[codeWindowRuntimeFileGateway] choose failed', error);
      return null;
    }
  };

/** Version 1 clients accept the layout but silently ignore these options.
 * Keep unconfigured templates shareable and refuse a silent downgrade.
 */
export const createCodeWindowFilePayload = (
  layout: CodeWindowLayout,
): CodeWindowFilePayload => {
  const buttonHasScript = layout.buttons.some((button) =>
    Boolean(button.scriptIdentifier || button.scriptSource),
  );
  return {
    version: buttonHasScript
      ? 3
      : layout.buttons.some(
            (button) =>
              (button.type === 'action' &&
                button.recordingMode === 'single-click') ||
              (button.type === 'label' && button.labelTargetMode === 'linked'),
          )
        ? 2
        : 1,
    layout: {
      ...layout,
      buttons: layout.buttons.map((button) => {
        const saved = { ...button };
        if (
          saved.scriptIdentifier === '' ||
          saved.scriptIdentifier === undefined
        )
          delete saved.scriptIdentifier;
        if (saved.scriptSource === '' || saved.scriptSource === undefined)
          delete saved.scriptSource;
        return saved;
      }),
    },
  };
};

export const saveRuntimeCodeWindowFile = async (
  layout: CodeWindowLayout,
  filePath?: string,
): Promise<string | null> => {
  const api = getCodeWindowApi();
  if (!api?.saveFile) {
    return null;
  }

  try {
    const payload = createCodeWindowFilePayload(layout);
    if (!isCodeWindowFilePayload(payload)) return null;
    return await api.saveFile(payload, filePath);
  } catch (error: unknown) {
    console.debug('[codeWindowRuntimeFileGateway] save failed', error);
    return null;
  }
};

export const subscribeRuntimeCodeWindowExternalOpen = (
  callback: (filePath: string) => void,
): (() => void) => {
  const api = getCodeWindowApi();
  if (!api?.onExternalOpen) {
    return () => undefined;
  }

  try {
    return api.onExternalOpen(callback);
  } catch (error: unknown) {
    console.debug(
      '[codeWindowRuntimeFileGateway] external open subscribe failed',
      error,
    );
    return () => undefined;
  }
};

export const subscribeRuntimeCodeWindowMenuOpen = (
  callback: () => void,
): (() => void) => {
  const api = globalThis.window.electronAPI;
  if (!api?.onOpenCodeWindowFile) {
    return () => undefined;
  }

  try {
    return api.onOpenCodeWindowFile(callback);
  } catch (error: unknown) {
    console.debug(
      '[codeWindowRuntimeFileGateway] menu subscribe failed',
      error,
    );
    return () => undefined;
  }
};

export const subscribeRuntimeCodeWindowMenuCreate = (
  callback: () => void,
): (() => void) => {
  const api = globalThis.window.electronAPI;
  if (!api?.onCreateCodeWindowFile) {
    return () => undefined;
  }

  try {
    return api.onCreateCodeWindowFile(callback);
  } catch (error: unknown) {
    console.debug(
      '[codeWindowRuntimeFileGateway] create menu subscribe failed',
      error,
    );
    return () => undefined;
  }
};

export const consumeRuntimeCodeWindowExternalOpen = async (
  expectedPath?: string,
): Promise<string | null> => {
  const api = getCodeWindowApi();
  if (!api?.consumeExternalOpen) {
    return null;
  }

  try {
    return await api.consumeExternalOpen(expectedPath);
  } catch (error: unknown) {
    console.debug('[codeWindowRuntimeFileGateway] consume failed', error);
    return null;
  }
};
