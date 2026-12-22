import { useCallback, useEffect, useRef, useState } from 'react';
import type { CodingPanelWindowCommand } from '../../../../../types/ipc/codingPanelWindow';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { openCodingPanelWindow } from '../gateways/codingPanelWindowGateway';
import lineoutTemplate from '../../../../../shared/codeWindowReport/templates/lineout.stcw?raw';
import scrumTemplate from '../../../../../shared/codeWindowReport/templates/scrum.stcw?raw';
import {
  isCodeWindowFilePayload,
  consumeRuntimeCodeWindowExternalOpen,
  chooseRuntimeCodeWindowFile,
  loadRuntimeCodeWindowFile,
  saveRuntimeCodeWindowFile,
  subscribeRuntimeCodeWindowExternalOpen,
  subscribeRuntimeCodeWindowMenuCreate,
  subscribeRuntimeCodeWindowMenuOpen,
} from '../gateways/codeWindowRuntimeFileGateway';
import {
  createEmptyCodeWindowLayout,
  getCodeWindowNameFromFilePath,
} from '../utils/createEmptyCodeWindowLayout';

// The package window owns the document. Closing its floating view must not
// turn a second Open into a new recording scope or reload over in-memory edits.
export function useRuntimeCodeWindowDocument(
  recordings: { readonly current: object },
  warn: (message: string | null) => void,
  listen = true,
) {
  const [sessionLayout, setSessionLayout] = useState<CodeWindowLayout | null>(
    null,
  );
  const [sessionFilePath, setSessionFilePathState] = useState<string | null>(
    null,
  );
  const additionalFiles = useRef(new Set<string>());
  const activeFile = useRef<string | null>(null);
  const setSessionFilePath = useCallback((path: string) => {
    activeFile.current = path;
    setSessionFilePathState(path);
  }, []);
  const [canvasGeneration, setCanvasGeneration] = useState(0);
  const saveLayoutInFlightRef = useRef(false);

  const latestRequest = useRef(0);

  const canReplace = useCallback(() => {
    if (Object.keys(recordings.current).length) {
      warn(
        '記録中のコードを確定または取り消してから、別のコードウィンドウを開いてください。',
      );
      void openCodingPanelWindow();
      return false;
    }
    return true;
  }, [recordings, warn]);

  const open = useCallback(
    async (path?: string) => {
      const request = ++latestRequest.current;
      const active = activeFile.current ?? undefined;
      // Always go through the validated reader. For a native source its
      // working path includes the digest, so a changed original is distinct.
      const file =
        path === undefined
          ? await chooseRuntimeCodeWindowFile(active)
          : await loadRuntimeCodeWindowFile(path, active);
      if (!file || request !== latestRequest.current) return;
      if (additionalFiles.current.has(file.filePath)) {
        warn('すでに追加の記録窓で開いています。コードモードの「記録窓に戻る」を使ってください。');
        await openCodingPanelWindow();
        return;
      }
      // Explicit Open on a saved STCW report returns to Report, even
      // from its Code tab. Never replace a live interval or native draft.
      const explicitReport =
        file.layout.report &&
        (path === undefined ? !file.nativeSource : /\.stcw$/i.test(path)) &&
        !Object.keys(recordings.current).length;
      if (file.filePath !== activeFile.current || explicitReport) {
        if (!canReplace()) return;
        setCanvasGeneration((previous) => previous + 1);
        setSessionLayout(file.layout);
        setSessionFilePath(file.filePath);
      }
      await openCodingPanelWindow();
    },
    [canReplace, recordings, setSessionFilePath],
  );

  useEffect(() => {
    if (!listen) return;
    // At launch the pending delivery and its notification can overlap.
    // Only the consumer that claimed this package's announcement may load.
    const consume = async (expected?: string): Promise<void> => {
      const path = await consumeRuntimeCodeWindowExternalOpen(expected);
      if (path) await open(path);
    };
    const unsubscribe = subscribeRuntimeCodeWindowExternalOpen(
      (path) => void consume(path),
    );
    void consume();
    return unsubscribe;
  }, [open, listen]);

  useEffect(
    () => listen ? subscribeRuntimeCodeWindowMenuOpen(() => void open()) : undefined,
    [open, listen],
  );

  const createRuntimeCodeWindow = useCallback(
    async (template?: 'lineout' | 'scrum') => {
      if (!canReplace()) return;
      const request = ++latestRequest.current;
      let layout = createEmptyCodeWindowLayout();
      if (template) {
        const sample: unknown = JSON.parse(
          template === 'lineout' ? lineoutTemplate : scrumTemplate,
        );
        if (!isCodeWindowFilePayload(sample))
          throw new Error('同梱 Report テンプレートを読み込めません。');
        layout = { ...sample.layout, id: layout.id };
      }
      const savedPath = await saveRuntimeCodeWindowFile(layout);
      if (!savedPath) return;
      const namedLayout = {
        ...layout,
        name: getCodeWindowNameFromFilePath(savedPath),
      };
      await saveRuntimeCodeWindowFile(namedLayout, savedPath);
      if (request !== latestRequest.current || !canReplace()) return;
      setCanvasGeneration((previous) => previous + 1);
      setSessionLayout(namedLayout);
      setSessionFilePath(savedPath);
      await openCodingPanelWindow();
    },
    [canReplace, setSessionFilePath],
  );

  useEffect(() => {
    if (!listen) return;
    return subscribeRuntimeCodeWindowMenuCreate((template) => {
      void createRuntimeCodeWindow(template);
    });
  }, [createRuntimeCodeWindow, listen]);

  const saveLayout = useCallback(
    async (
      command: Extract<CodingPanelWindowCommand, { type: 'save-layout' }>,
    ) => {
      if (saveLayoutInFlightRef.current) return;
      saveLayoutInFlightRef.current = true;
      const owner = activeFile.current;
      setSessionLayout(command.layout);
      try {
        const savedPath = await saveRuntimeCodeWindowFile(
          command.layout,
          command.saveAs
            ? undefined
            : (command.filePath ?? sessionFilePath ?? undefined),
        );
        if (savedPath && activeFile.current === owner) {
          setSessionFilePath(savedPath);
        }
      } finally {
        saveLayoutInFlightRef.current = false;
      }
    },
    [sessionFilePath, setSessionFilePath],
  );

  return {
    activeFile, additionalFiles,
    sessionLayout,
    setSessionLayout,
    sessionFilePath,
    canvasGeneration,
    saveLayout,
  };
}
