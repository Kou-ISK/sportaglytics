import {validWorkingBehavior} from '../../../../../types/settings/workingBehavior';
import { validWorkingLinks } from '../../../../../types/settings/workingLinks';
import { validCanvasBase } from '../../../../../types/settings/workingCanvas';
import { validWorkingAppearance } from '../../../../../types/settings/workingAppearance';
import { validWorkingShortcut } from '../../../../../types/settings/workingShortcut';
import { isTransitionEffect, validTransitionLabels } from '../../../../../types/settings/transitionLabels';
import { isButtonLink, validNoteSetting } from '../../../../../types/ipc/codingPanelWindow';
import { isReportChartView } from '../../../../../types/settings/reportChartView';
import { validIndependentStarts } from '../../../../../types/settings/independentStarts';
import { isCodeWindowReport, usesReportCodeRows } from '../../../../../types/settings/codeWindowReport';
import { validCopiedShortcut } from '../../../../../types/settings/nativeShortcut';
import { isNativeBitmapBudget } from '../../../../../types/settings/nativeBitmap';
import type { NativeButtonBitmap } from '../../../../../types/settings/nativeBitmap';
import {
  isNativeDraft,
  isNativeButtonOrigin,
} from '../../../../../types/settings/nativeDraft';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';

type CodeWindowFilePayload = {
  version: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
  layout: CodeWindowLayout;
};

export interface RuntimeCodeWindowFile {
  layout: CodeWindowLayout;
  filePath: string;
  nativeSource?: boolean;
  verifiedFamily?:true;
}

const getCodeWindowApi = () => globalThis.window.electronAPI?.codeWindow;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const scriptKeys = ['scriptIdentifier', 'scriptSource'] as const;

const hasScriptMetadata = (button: Record<string, unknown>): boolean =>
  scriptKeys.some((key) => Object.hasOwn(button, key));

const validScriptButton = (button: unknown, allowNative: boolean): boolean =>
  isRecord(button) &&
  typeof button.id === 'string' &&
  button.id.trim().length > 0 &&
  ((button.type === 'native' &&
    allowNative &&
    isNativeButtonOrigin(button.nativeOrigin) &&
    button.hotkey === undefined) ||
    ((button.type === 'action' || button.type === 'label' || button.type === 'toggle' || button.type === 'inactive' || button.type === 'movie') &&
      button.nativeOrigin === undefined)) &&
  validCopiedShortcut(button) &&
  (allowNative || (button.copiedRecordingKey === undefined && button.copiedShortcutEvent === undefined)) &&
  typeof button.name === 'string' &&
  (button.type === 'native' || button.name.trim().length > 0 ||
    (button.type === 'toggle' && button.name === '' &&
      typeof button.scriptSource === 'string' && button.scriptSource.trim().length > 0)) &&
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
      (typeof button[key] === 'string' &&
        (button[key].length > 0 || button.type === 'native')),
  );

// Never attach active editor links to a native-derived button. Raw links
// stay ordered, unexecuted provenance in layout.nativeDraft.
function validNativeBindings(buttons: unknown[], links: unknown): boolean {
  const refs = new Set<number>(),
    inert = new Set<string>();
  const images: NativeButtonBitmap[] = [];
  for (const b of buttons) {
    if (!isRecord(b) || b.type !== 'native') continue;
    if (!isNativeButtonOrigin(b.nativeOrigin) || refs.has(b.nativeOrigin.ref))
      return false;
    refs.add(b.nativeOrigin.ref);
    inert.add(String(b.id));
    if (b.nativeOrigin.appearance?.image)
      images.push(b.nativeOrigin.appearance.image);
  }
  return (
    isNativeBitmapBudget(images) &&
    (links === undefined ||
      (Array.isArray(links) &&
        links.every(
          (l) =>
            isRecord(l) &&
            typeof l.fromButtonId === 'string' &&
            typeof l.toButtonId === 'string' &&
            !inert.has(l.fromButtonId) &&
            !inert.has(l.toButtonId),
        )))
  );
}

function requiresV8(button: unknown) {
  if (!isRecord(button)) return false;
  const view = button.reportChartView;
  return button.type === 'inactive' || button.type === 'movie' ||
    (isRecord(view) && (view.style === 'heatMap' || view.xAxis !== undefined ||
      view.yAxis !== undefined || view.categoryGroup !== undefined));
}

export const isCodeWindowFilePayload = (
  value: unknown,
): value is CodeWindowFilePayload => {
  const native = isRecord(value) && isRecord(value.layout) && value.layout.nativeDraft !== undefined;
  const links = isRecord(value) && isRecord(value.layout) ? value.layout.buttonLinks : undefined;
  const transitions = Array.isArray(links) && links.some(l => isRecord(l) && isTransitionEffect(l.type));
  const starts = Array.isArray(links) && links.some(l => isRecord(l) && l.type === 'start');
  return (
    isRecord(value) &&
    (value.version === 14 || value.version === 13 || value.version === 12 || value.version === 11 || (value.version === 10) === transitions) &&
    (value.version === 14 || value.version === 13 || value.version === 12 || value.version === 11 || value.version === 10 || value.version === 9 || value.version === 8 || (value.version === 7) === starts) &&
    (value.version === 1 ||
      value.version === 2 ||
      value.version === 3 ||
      value.version === 4 || value.version === 5 || value.version === 6 || value.version === 7 || value.version === 8 || value.version === 9 || value.version === 10 || value.version === 11 || value.version === 12 || value.version === 13 || value.version === 14) &&
    isRecord(value.layout) &&
    typeof value.layout.id === 'string' &&
    typeof value.layout.name === 'string' &&
    typeof value.layout.canvasWidth === 'number' &&
    typeof value.layout.canvasHeight === 'number' && validCanvasBase(value.layout) &&
    Array.isArray(value.layout.buttons) &&
    ((value.version === 14) === usesReportCodeRows(value.layout.report)) &&
    (value.version === 14 || (value.version === 13) === value.layout.buttons.some((b:unknown)=>isRecord(b)&&b.workingBehavior!==undefined)) &&
    (value.version === 14 || value.version === 13 || (value.version === 12) === (value.layout.workingLinks !== undefined)) &&
    (value.version >= 12 || (value.version === 11) === value.layout.buttons.some((b:unknown) => isRecord(b) && b.workingShortcut !== undefined)) &&
    value.layout.buttons.every((b:unknown) => isRecord(b) && validWorkingBehavior(b) && validWorkingAppearance(b) && validWorkingShortcut(b)) &&
    (value.version >= 10 || (value.version === 9) === value.layout.buttons.some((b:unknown) => isRecord(b) && b.notePrompt !== undefined)) &&
    value.layout.buttons.every((b:unknown) => !isRecord(b) || validNoteSetting(b)) &&
    (value.version >= 9 || (value.version === 8) === value.layout.buttons.some(requiresV8)) &&
    (value.version < 8 || links === undefined || (Array.isArray(links) && links.every(isButtonLink))) &&
    value.layout.buttons.every((b:unknown)=>!isRecord(b) ||
      (b.type!=='inactive' && b.type!=='movie') ||
      (b.hotkey === undefined && b.copiedRecordingKey === undefined &&
       b.copiedShortcutEvent === undefined && !b.nativeOrigin &&
       (links === undefined || (Array.isArray(links) && !links.some(l=>isRecord(l) &&
         (l.fromButtonId===b.id || l.toButtonId===b.id)))))) &&
    value.layout.buttons.every((button: unknown) => !isRecord(button) || button.reportChartView === undefined ||
      (typeof value.version === 'number' && value.version >= 3 && typeof button.scriptSource === 'string' && isReportChartView(button.reportChartView))) &&
    // A local Toggle is explicit. Never reinterpret an unknown legacy type,
    // a numeric native role or a copy with a stored native shortcut.
    (value.version >= 8 || starts || (value.version === 6) === value.layout.buttons.some((b: unknown) => isRecord(b) && b.type === 'toggle')) &&
    value.layout.buttons.every((b: unknown) => !isRecord(b) || b.type !== 'toggle' ||
      (!b.copiedRecordingKey && !b.copiedShortcutEvent && !b.nativeOrigin)) &&
    (value.version >= 6 ? value.layout.report === undefined || isCodeWindowReport(value.layout.report) :
      value.version === 5 ? isCodeWindowReport(value.layout.report) : value.layout.report === undefined) &&
    (value.version === 4 || (value.version >= 5 && value.layout.nativeDraft !== undefined)
      ? isNativeDraft(value.layout.nativeDraft)
      : value.layout.nativeDraft === undefined) &&
    validWorkingLinks(value.layout as unknown as CodeWindowLayout) &&
    (value.version >= 3
      ? value.layout.buttons.every((button: unknown) =>
          validScriptButton(button, native),
        ) &&
        (value.layout.nativeDraft === undefined ||
          validNativeBindings(
            value.layout.buttons,
            value.layout.buttonLinks,
          )) &&
        new Set(value.layout.buttons.map((button: { id: string }) => button.id))
          .size === value.layout.buttons.length &&
        (!transitions || validTransitionLabels(value.layout as unknown as CodeWindowLayout)) &&
        (!starts || (links.every(isButtonLink) && validIndependentStarts(value.layout as unknown as CodeWindowLayout)))
      : !value.layout.buttons.some(
          (button: unknown) =>
            isRecord(button) &&
            (hasScriptMetadata(button) ||
              button.nativeOrigin !== undefined ||
              button.copiedRecordingKey !== undefined ||
              button.copiedShortcutEvent !== undefined ||
              button.type === 'native'),
        ))
  );
};

export const loadRuntimeCodeWindowFile = async (
  filePath: string, activeWorkingPath?: string|string[],
): Promise<RuntimeCodeWindowFile | null> => {
  const api = getCodeWindowApi();
  if (!api?.loadFile) {
    return null;
  }

  try {
    const result = await api.loadFile(filePath, activeWorkingPath);
    if (!result || !isCodeWindowFilePayload(result.codeWindow)) {
      return null;
    }
    return {
      layout: result.codeWindow.layout,
      filePath: result.filePath,
      ...(result.verifiedFamily===true?{verifiedFamily:true as const}:{}),
    };
  } catch (error: unknown) {
    console.debug('[codeWindowRuntimeFileGateway] load failed', error);
    return null;
  }
};

export async function choosePaletteSource(): Promise<CodeWindowLayout | null> {
  try {
    const file = await getCodeWindowApi()?.loadFile?.(undefined, undefined, 'palette');
    return file && isCodeWindowFilePayload(file.codeWindow) && file.codeWindow.layout.nativeDraft
      ? file.codeWindow.layout : null;
  } catch {
    return null;
  }
}

export const chooseRuntimeCodeWindowFile =
  async (activeWorkingPath?: string|string[]): Promise<RuntimeCodeWindowFile | null> => {
    const api = getCodeWindowApi();
    if (!api?.loadFile) {
      return null;
    }

    try {
      const result = await api.loadFile(undefined, activeWorkingPath);
      if (!result || !isCodeWindowFilePayload(result.codeWindow)) {
        return null;
      }
      return {
        layout: result.codeWindow.layout,
        filePath: result.filePath,
        nativeSource: result.nativeSource,
        ...(result.verifiedFamily===true?{verifiedFamily:true as const}:{}),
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
    version: usesReportCodeRows(layout.report) ? 14 : layout.buttons.some(b=>b.workingBehavior!==undefined) ? 13 : layout.workingLinks !== undefined ? 12 : layout.buttons.some(b=>b.workingShortcut!==undefined) ? 11 :
      layout.buttonLinks?.some(l => isTransitionEffect(l.type)) ? 10 : layout.buttons.some(b => b.notePrompt !== undefined) ? 9 : layout.buttons.some(requiresV8) ? 8 : layout.buttonLinks?.some(l => l.type === 'start') ? 7 : layout.buttons.some(b => b.type === 'toggle') ? 6 : layout.report ? 5 :
      layout.nativeDraft ||
      layout.buttons.some(
        (b) => b.type === 'native' || b.nativeOrigin !== undefined,
      )
        ? 4
        : buttonHasScript
          ? 3
          : layout.buttons.some(
                (button) =>
                  (button.type === 'action' &&
                    button.recordingMode === 'single-click') ||
                  (button.type === 'label' &&
                    button.labelTargetMode === 'linked'),
              )
            ? 2
            : 1,
    layout: {
      ...layout,
      buttons: layout.buttons.map((button) => {
        const saved = { ...button };
        if (
          (saved.type !== 'native' && saved.scriptIdentifier === '') ||
          saved.scriptIdentifier === undefined
        )
          delete saved.scriptIdentifier;
        if (
          (saved.type !== 'native' && saved.scriptSource === '') ||
          saved.scriptSource === undefined
        )
          delete saved.scriptSource;
        return saved;
      }),
    },
  };
};

export const saveRuntimeCodeWindowFile = async (
  layout: CodeWindowLayout,
  filePath?: string,
  protectedPaths?: string[],
): Promise<string | null> => {
  const api = getCodeWindowApi();
  if (!api?.saveFile) {
    return null;
  }

  try {
    const payload = createCodeWindowFilePayload(layout);
    if (!isCodeWindowFilePayload(payload)) return null;
    return protectedPaths?.length
      ? await api.saveFile(payload, filePath, protectedPaths)
      : await api.saveFile(payload, filePath);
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
  callback: (template?: 'lineout' | 'scrum') => void,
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
