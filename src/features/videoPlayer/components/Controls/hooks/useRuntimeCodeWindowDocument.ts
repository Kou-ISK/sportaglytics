import { checkpointCanvas,clearRecovery } from '../gateways/codeWindowRecovery';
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
  peer?: import('./useAdditionalWriter').WriterSession,
) {
  const listen = !peer;
  const [sessionLayout, setSessionLayout] = useState<CodeWindowLayout | null>(
    peer?.file.layout ?? null,
  );
  const [sessionFilePath, setSessionFilePathState] = useState<string | null>(
    peer?.file.filePath ?? null,
  );
  const additionalFiles = useRef(new Set<string>());
  const activeFile = useRef<string | null>(peer?.file.filePath ?? null);
  const setSessionFilePath = useCallback((path: string) => {
    activeFile.current = path;
    setSessionFilePathState(path);
  }, []);
  const [verified, setVerified]=useState<CodeWindowLayout|undefined>(()=>peer?.file.verifiedFamily ? peer.file.layout:undefined);
  const [canvasGeneration, setCanvasGeneration] = useState(0);
  const saveLayoutInFlightRef = useRef(false);

  const baseline = useRef<CodeWindowLayout|null>(peer?.file.layout??null);
  const latestEdit = useRef<CodeWindowLayout|null>(null);
  const commitEdit = useCallback((layout:CodeWindowLayout)=>{
    latestEdit.current=layout;
    setSessionLayout(layout);
    if(activeFile.current&&baseline.current&&!checkpointCanvas(activeFile.current,baseline.current,layout))
      warn('復旧用コピーを自動保存できません。手動で保存してください。');
  },[warn]);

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
      const active = additionalFiles.current.size
        ? [...(activeFile.current ? [activeFile.current] : []), ...additionalFiles.current]
        : activeFile.current ?? undefined;
      // Always go through the validated reader. For a native source its
      // working path includes the digest, so a changed original is distinct.
      const file =
        path === undefined
          ? await chooseRuntimeCodeWindowFile(active)
          : await loadRuntimeCodeWindowFile(path, active);
      if (!file || request !== latestRequest.current) return;
      if (additionalFiles.current.has(file.filePath)) {
        warn(
          'すでに追加の記録窓で開いています。コードモードの「記録窓に戻る」を使ってください。',
        );
        await openCodingPanelWindow();
        return;
      }
      // Explicit Open on a saved STCW report returns to Report, even
      // from its Code tab. Never replace a live interval or native draft.
      const explicitReport =
        file.layout.report &&
        (path === undefined ? !file.nativeSource : /\.stcw$/i.test(path)) &&
        !Object.keys(recordings.current).length;
      if(file.filePath===activeFile.current && !explicitReport){
        // Keep unsaved edits. Revalidation is owned by the main process.
        if (!Object.keys(recordings.current).length) setVerified(file.verifiedFamily?file.layout:undefined);
      }else{
        if (!canReplace()) return;
        setCanvasGeneration((previous) => previous + 1);
        baseline.current=file.layout;
        latestEdit.current=null;
        setVerified(file.verifiedFamily ? file.layout : undefined);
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
    () =>
      listen
        ? subscribeRuntimeCodeWindowMenuOpen(() => void open())
        : undefined,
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
      const savedPath = await saveRuntimeCodeWindowFile(layout, undefined, [
        ...additionalFiles.current,
      ]);
      if (!savedPath) return;
      const namedLayout = {
        ...layout,
        name: getCodeWindowNameFromFilePath(savedPath),
      };
      if (
        !(await saveRuntimeCodeWindowFile(namedLayout, savedPath, [
          ...additionalFiles.current,
        ]))
      ) {
        warn(
          '新しいコードウィンドウを保存できませんでした。現在の文書を維持します。',
        );
        return;
      }
      if (request !== latestRequest.current || !canReplace()) return;
      setCanvasGeneration((previous) => previous + 1);
      baseline.current=namedLayout;
      latestEdit.current=null;
      setVerified(undefined);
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
      const savedEdit=latestEdit.current;
      const opening=baseline.current;
      const binding = peer?.binding;
      const revision = binding?.revision;
      if (binding) binding.dirty = true;
      const excluded = binding?.protectedFiles() ?? [
        ...additionalFiles.current,
      ];
      setSessionLayout(command.layout);
      try {
        const savedPath = await saveRuntimeCodeWindowFile(
          command.layout,
          command.saveAs ? undefined : (owner ?? sessionFilePath ?? undefined),
          excluded,
        );
        if (savedPath && activeFile.current === owner && opening===baseline.current) {
          if (binding) {
            binding.saved({ filePath: savedPath, layout: command.layout });
            if (binding.revision === revision) binding.dirty = false;
          }
          if (savedPath!==owner) setVerified(undefined);
          baseline.current=command.layout;
          setSessionFilePath(savedPath);
          const newer=latestEdit.current;
          const ok=newer&&newer!==savedEdit
            ? checkpointCanvas(savedPath,command.layout,newer)
            : clearRecovery(savedPath);
          if(ok&&owner&&owner!==savedPath)clearRecovery(owner);
          warn(ok?null:'復旧用コピーの更新に失敗しました。編集中の内容を手動で保存してください。');
        } else if (!savedPath && activeFile.current === owner) {
          warn(
            '保存していません。編集内容はこの試合のウィンドウに残っています。',
          );
        }
      } finally {
        saveLayoutInFlightRef.current = false;
      }
    },
    [sessionFilePath, setSessionFilePath, peer, warn],
  );

  return {
    activeFile,
    additionalFiles,
    verified,
    sessionLayout,
    setSessionLayout:commitEdit,
    sessionFilePath,
    canvasGeneration,
    saveLayout,
  };
}
