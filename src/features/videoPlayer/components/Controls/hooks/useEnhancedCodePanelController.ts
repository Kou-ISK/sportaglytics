import { collectInstanceCounts } from '../domain/instanceCounts';
import { getDueAutomaticRecordingEnd } from '../domain/automaticRecording';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { useCaptureCodingClock } from './useCaptureCodingClock';
import { runtimeButtonName } from '../domain/runtimeButtonName';
import lineoutTemplate from '../../../../../shared/codeWindowReport/templates/lineout.stcw?raw';
import scrumTemplate from '../../../../../shared/codeWindowReport/templates/scrum.stcw?raw';
import {isCodeWindowFilePayload} from '../gateways/codeWindowRuntimeFileGateway';
import { useCodingPanelCommands } from './useCodingPanelCommands';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useActionPreset } from '../../../../../contexts/ActionPresetContext';
import type {
  CodingPanelWindowCommand,
  CodingPanelWindowSyncPayload,
} from '../../../../../types/ipc/codingPanelWindow';
import type {
  ActionDefinition,
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { useSettings } from '../../../../../hooks/useSettings';
import type { TeamContext } from '../../../../../utils/teamPlaceholder';
import { classifyActionName } from '../../../../../utils/labelExtractors';
import { buildEffectiveLinks } from '../effectiveLinks';
import { useLabelSelections } from './useLabelSelections';
import {
  findSourceRecordingKey,
  useActiveRecordings,
  type RecordedCodeInstance,
} from './useActiveRecordings';
import {
  describeScriptBlock,
} from '../domain/scriptedLayout';
import { useRecordingCompletion } from './useRecordingCompletion';
import { useCodePanelSettings } from './useCodePanelSettings';
import { useCodePanelInteractions } from './useCodePanelInteractions';
import type { EnhancedCodePanelProps } from '../EnhancedCodePanel.types';
import type { EnhancedCodePanelViewProps } from '../EnhancedCodePanelView';
import { useCodingTime } from './useCodingTime';
import { useAutomaticRecordingCompletion } from './useAutomaticRecordingCompletion';
import {
  openCodingPanelWindow,
  syncCodingPanelWindow,
} from '../gateways/codingPanelWindowGateway';
import {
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

interface UseEnhancedCodePanelControllerResult {
  triggerAction: (
    teamName: string,
    actionName: string,
    buttonId?: string,
  ) => void;
  viewProps: EnhancedCodePanelViewProps;
}

export const useEnhancedCodePanelController = ({
  codingTime,
  captureSource,
  codingDuration,
  timeline,
  documentEditable = true,
  documentRevision = 0,
  addTimelineData,
  teamNames,
  firstTeamName,
  selectedIds = [],
  selectedTimelineLabels = [],
  onApplyLabels,
  windowHotkeys = [],
  onHotkeyKeyDown,
  onHotkeyKeyUp,
  onActiveLayoutChange,
  onRecordingLayoutChange,
  labelNavigation, onLabelStep,
}: EnhancedCodePanelProps): UseEnhancedCodePanelControllerResult => {
  const { activeActions } = useActionPreset();
  const { settings } = useSettings();
  const [sessionLayout, setSessionLayout] = useState<CodeWindowLayout | null>(
    null,
  );
  const [sessionFilePath, setSessionFilePathState] = useState<string | null>(null);
  const activeFile = useRef<string | null>(null);
  const setSessionFilePath = useCallback((path:string) => {
    activeFile.current = path;
    setSessionFilePathState(path);
  }, []);
  const [canvasGeneration, setCanvasGeneration] = useState(0);
  const saveLayoutInFlightRef = useRef(false);

  const teamContext: TeamContext = useMemo(
    () => ({
      team1Name: teamNames[0] || '',
      team2Name: teamNames[1] || '',
    }),
    [teamNames],
  );

  const settingsLayout = useMemo((): CodeWindowLayout | null => {
    if (
      !settings.codingPanel?.codeWindows ||
      !settings.codingPanel?.activeCodeWindowId
    ) {
      return null;
    }
    return (
      settings.codingPanel.codeWindows.find(
        (layout) => layout.id === settings.codingPanel?.activeCodeWindowId,
      ) || null
    );
  }, [
    settings.codingPanel?.codeWindows,
    settings.codingPanel?.activeCodeWindowId,
  ]);
  const rawLayout = sessionLayout ?? settingsLayout;
  const {
    activeRecordings,
    setActiveRecordings,
    activeRecordingsRef,
    primaryAction,
    setPrimaryAction,
    isSameActionName,
    resolveRecordingKey,
    isRecording,
  } = useActiveRecordings(teamNames);

  // Opening another file creates a new runtime identity, even for copied
  // templates with shared layout/button IDs. Editing or Save As keeps it.
  const canvasScope = rawLayout
    ? JSON.stringify([canvasGeneration, rawLayout.id])
    : undefined;
  const activeCanvasButtonIds = useMemo(
    () =>
      Object.values(activeRecordings).flatMap(({ source }) =>
        source && source.scope === canvasScope ? [source.buttonId] : [],
      ),
    [activeRecordings, canvasScope],
  );
  const activeCodeGuards = useMemo(
    () => Object.values(activeRecordings).flatMap(({ source }) =>
      source?.codeGuard && source.scope === canvasScope
        ? [{ buttonId: source.buttonId, guard: source.codeGuard }] : []),
    [activeRecordings, canvasScope],
  );
  const scripted = useMemo(
    () => resolveRecordingLayout(rawLayout, activeCanvasButtonIds, undefined, activeCodeGuards),
    [rawLayout, activeCanvasButtonIds, activeCodeGuards],
  );
  const customLayout = scripted.layout;
  const instanceCounts = useMemo(() => {
    if (!timeline || !documentEditable) return;
    const results = collectInstanceCounts(scripted, timeline, teamContext);
    if (results.length) return results.map(({ buttonId, count }) => ({ buttonId, count }));
  }, [documentEditable, scripted, teamContext, timeline]);

  useEffect(() => {
    onActiveLayoutChange?.(customLayout);
  }, [customLayout, onActiveLayoutChange]);

  const openRuntimeCodeWindowFile = useCallback(async (filePath: string) => {
    const file = await loadRuntimeCodeWindowFile(filePath, activeFile.current ?? undefined);
    if (!file) return;
    if (/\.cwcode2sc$/i.test(filePath) && activeFile.current === file.filePath) {
      await consumeRuntimeCodeWindowExternalOpen(filePath);
      await openCodingPanelWindow();
      return;
    }
    setCanvasGeneration((previous) => previous + 1);
    setSessionLayout(file.layout);
    setSessionFilePath(file.filePath);
    await consumeRuntimeCodeWindowExternalOpen(filePath);
    await openCodingPanelWindow();
  }, [setSessionFilePath]);

  const chooseRuntimeCodeWindow = useCallback(async () => {
    const file = await chooseRuntimeCodeWindowFile(activeFile.current ?? undefined);
    if (!file) return;
    if (file.nativeSource && file.filePath === activeFile.current) {
      await openCodingPanelWindow();
      return;
    }
    setCanvasGeneration((previous) => previous + 1);
    setSessionLayout(file.layout);
    setSessionFilePath(file.filePath);
    await openCodingPanelWindow();
  }, [setSessionFilePath]);

  useEffect(() => {
    const unsubscribe = subscribeRuntimeCodeWindowExternalOpen((filePath) => {
      void openRuntimeCodeWindowFile(filePath);
    });

    const consumePending = async (): Promise<void> => {
      const pendingPath = await consumeRuntimeCodeWindowExternalOpen();
      if (pendingPath) {
        await openRuntimeCodeWindowFile(pendingPath);
      }
    };
    void consumePending();

    return unsubscribe;
  }, [openRuntimeCodeWindowFile]);

  useEffect(() => {
    return subscribeRuntimeCodeWindowMenuOpen(() => {
      void chooseRuntimeCodeWindow();
    });
  }, [chooseRuntimeCodeWindow]);

  const createRuntimeCodeWindow = useCallback(async (template?: 'lineout' | 'scrum') => {
    let layout = createEmptyCodeWindowLayout();
    if (template) {
      const sample: unknown = JSON.parse(template === 'lineout' ? lineoutTemplate : scrumTemplate);
      if (!isCodeWindowFilePayload(sample)) throw new Error('同梱 Report テンプレートを読み込めません。');
      layout = { ...sample.layout, id: layout.id };
    }
    const savedPath = await saveRuntimeCodeWindowFile(layout);
    if (!savedPath) return;
    const namedLayout = {
      ...layout,
      name: getCodeWindowNameFromFilePath(savedPath),
    };
    await saveRuntimeCodeWindowFile(namedLayout, savedPath);
    setCanvasGeneration((previous) => previous + 1);
    setSessionLayout(namedLayout);
    setSessionFilePath(savedPath);
    await openCodingPanelWindow();
  }, [setSessionFilePath]);

  useEffect(() => {
    return subscribeRuntimeCodeWindowMenuCreate((template) => {
      void createRuntimeCodeWindow(template);
    });
  }, [createRuntimeCodeWindow]);

  const { labelSelections, labelSelectionsRef, updateLabelSelections } =
    useLabelSelections();
  const { activeMode, setActiveMode, actionLinks } = useCodePanelSettings(
    settings.codingPanel,
  );
  const [documentMode, setDocumentMode] = useState<{labelSession?: string; scope:string; mode:'code'|'label'|'edit'|'report'}>();
  const keyboardMode = documentMode && documentMode.scope === canvasScope ? documentMode.mode :
    customLayout?.report ? 'report' : customLayout?.nativeDraft ? 'edit' : activeMode;
  const labelSession = documentEditable && !isRecording && keyboardMode === 'label' &&
    documentMode?.scope === canvasScope ? documentMode?.labelSession : undefined;
  useLayoutEffect(() => {
    const buttons = documentEditable && (keyboardMode === 'code' || keyboardMode === 'label') ?
      (customLayout?.buttons ?? []).filter(b => !scripted.unavailable.has(b.id)) : [];
    onRecordingLayoutChange?.({labelSession, scope:canvasScope, buttons, labelMode: keyboardMode === 'label'});
  }, [canvasScope, customLayout, documentEditable, keyboardMode, labelSession, onRecordingLayoutChange, scripted]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const setWarning = useCallback((message: string | null): void => {
    setStatusMessage(message);
  }, []);
  const recentActionsRef = useRef<string[]>([]);
  const lastRecorded = useRef<RecordedCodeInstance | null>(null);
  useLayoutEffect(() => {
    lastRecorded.current = null;
  }, [canvasScope, documentEditable, documentRevision]);
  const [activeLabelButtons, setActiveLabelButtons] = useState<
    Record<string, boolean>
  >({});
  const layoutContainerRef = useRef<HTMLDivElement | null>(null);

  const { enabled, matches, interrupted, sessionId, current, getCurrentTime, select, identity, last } =
    useCaptureCodingClock(
      captureSource,
      keyboardMode === 'code' && rawLayout?.nativeDraft ? canvasScope : undefined,
      documentRevision,
      documentEditable ? codingTime : null,
    );
  const ready = current !== null;
  useLayoutEffect(() => {
    lastRecorded.current = null;
  }, [enabled]);
  useLayoutEffect(() => {
    // Pending recordings and labels belong to the successfully loaded document.
    activeRecordingsRef.current = {};
    setActiveRecordings({});
    labelSelectionsRef.current = {};
    updateLabelSelections({});
    recentActionsRef.current = [];
    setActiveLabelButtons({});
    setPrimaryAction(null);
  }, [
    documentEditable,
    documentRevision,
    activeRecordingsRef,
    setActiveRecordings,
    labelSelectionsRef,
    updateLabelSelections,
    setPrimaryAction,
  ]);

  const getCodingDuration = useCodingTime(
    !enabled && typeof codingDuration === 'number' && codingDuration > 0
      ? codingDuration
      : null,
  );
  const completeRecording = useRecordingCompletion({
    activeRecordingsRef,
    getCodingDuration,
    addTimelineData,
    lastRecorded,
    getCurrentTime,
    labelSelectionsRef,
    updateLabelSelections,
    setPrimaryAction,
    recentActionsRef,
    setActiveRecordings,
  });

  useLayoutEffect(() => {
    if (!enabled || matches) return;
    // At Stop (or loss of the source), finish only on the last trusted
    // recording sample. Never close an interval at the rewound playhead.
    if (last.current !== null && documentEditable) {
      for (const key of Object.keys(activeRecordingsRef.current))
        completeRecording(key, undefined, last.current);
    }
    if (!interrupted) select(undefined);
    else setWarning('収録時刻での記録を終了しました。区間を確認し、Capture を解除して再生位置での記録に戻ってください。');
  }, [activeRecordingsRef, completeRecording, documentEditable, enabled, interrupted, last, matches, select, setWarning]);

  useAutomaticRecordingCompletion(
    current,
    enabled ? undefined : codingDuration,
    activeRecordingsRef,
    completeRecording,
    activeRecordings,
  );

  const effectiveLinks = useMemo(
    () => buildEffectiveLinks(actionLinks, customLayout, teamContext),
    [actionLinks, customLayout, teamContext],
  );

  const {
    handleActionClick,
    handleLabelSelect,
    handleCustomButtonClick: handleResolvedButtonClick,
    getActionLabels,
  } = useCodePanelInteractions({
    recordingRoutes: scripted.recordingRoutes,
    unavailable: scripted.unavailable,
    activeMode,
    activeActions,
    teamNames,
    teamContext,
    selectedIds,
    onApplyLabels,
    lastRecorded,
    customLayout,
    canvasScope,
    effectiveLinks,
    isSameActionName,
    resolveRecordingKey,
    getCurrentTime,
    setActiveRecordings,
    updateLabelSelections,
    setPrimaryAction,
    setWarning,
    completeRecording,
    recentActionsRef,
    activeRecordingsRef,
    setActiveLabelButtons,
  });

  const handleCustomButtonClick = useCallback(
    (button: CodeWindowButton, operation?: 'remove'): void => {
      if (
        operation === 'remove' &&
        (isRecording ||
          activeMode !== 'label' ||
          button.type !== 'label' ||
          scripted.unavailable.has(button.id))
      )
        return;
      if (enabled && getCurrentTime() === null) return;
      if (button.type === 'native') return;
      // Reject stale activations while the canvas is in Edit or Report mode.
      if (scripted.recordingRoutes && keyboardMode !== 'code' && button.nativeOrigin && button.type === 'action') return;
      const status = scripted.statuses.get(button.id);
      const guard = status?.status === 'resolved' ? status.effects.codeGuard : undefined;
      if (guard && keyboardMode !== 'code') return;
      if (status?.status === 'resolved' && status.effects.stateDependent) {
        // Input can arrive before React commits the previous Stop. Never let
        // an old title fall through to the native last-recorded label path.
        const live = Object.values(activeRecordingsRef.current);
        if (
          !live.length ||
          live.length !== activeCanvasButtonIds.length ||
          live.some(
            ({ source }) =>
              !source ||
              source.scope !== canvasScope ||
              !activeCanvasButtonIds.includes(source.buttonId),
          )
        )
          return;
        if (guard && button.recordingMode === 'single-click') {
          // The canvas holds the row chosen at activation so a running clip
          // does not change identity. A new press must independently satisfy
          // that same condition *now*, including before a pending timer tick.
          const position = getCurrentTime();
          if (position === null) return;
          const duration = getCodingDuration() ?? undefined;
          const currentIds = live.flatMap(session =>
            session.source && getDueAutomaticRecordingEnd(session, position, duration) === null
              ? [session.source.buttonId] : [],
          );
          const fresh = resolveRecordingLayout(rawLayout, currentIds);
          const currentStatus = fresh.statuses.get(button.id);
          if (fresh.unavailable.has(button.id) || currentStatus?.status !== 'resolved' ||
              currentStatus.effects.codeGuard !== guard) {
            setWarning('開始時の条件が変わったため、記録の延長・再開始は行いません。');
            return;
          }
        }
      }
      if (scripted.unavailable.has(button.id)) {
        const activeKey =
          canvasScope &&
          findSourceRecordingKey(activeRecordingsRef.current, {
            scope: canvasScope,
            buttonId: button.id,
          });
        if (activeKey) completeRecording(activeKey);
        else setWarning(describeScriptBlock(scripted, button.id));
        return;
      }
      const effectiveButton = customLayout?.buttons.find(
        ({ id }) => id === button.id,
      );
      if (effectiveButton)
        handleResolvedButtonClick(effectiveButton, operation, guard);
    },
    [
      activeMode,
      keyboardMode,
      isRecording,
      scripted,
      activeCanvasButtonIds,
      canvasScope,
      activeRecordingsRef,
      completeRecording,
      setWarning,
      customLayout,
      handleResolvedButtonClick,
      rawLayout,
      getCodingDuration,
      enabled,
      getCurrentTime,
    ],
  );

  // A delayed click or IPC from a previous recording must not cancel a
  // restarted Code, even at the same position with identical document IDs.
  const activeCodeBatch = useMemo(() => {
    if (!canvasScope || keyboardMode !== 'code' || !documentEditable || !ready ||
        !isRecording || Object.values(activeRecordings).some(
          session => session.source?.scope !== canvasScope,
        )) return;
    return crypto.randomUUID();
  }, [activeRecordings, canvasScope, documentEditable, isRecording, keyboardMode, ready]);

  const codingPanelWindowPayload = useMemo(
    (): CodingPanelWindowSyncPayload => ({
      labelNavigation: labelSession ? labelNavigation : undefined,
      activeCodeBatch,
      instanceCounts,
      captureClock: sessionId ? { sessionId, enabled, ready } : undefined,
      activeMode,
      customLayout: rawLayout,
      teamNames,
      firstTeamName,
      activeActions,
      activeRecordings,
      activeCanvasButtonIds,
      activeCodeGuards,
      primaryAction,
      activeLabelButtons,
      isRecording,
      labelSelections,
      selectedTimelineLabels,
      statusMessage: documentEditable
        ? statusMessage
        : 'タイムラインの読み込みが完了するまでタグ付けを停止しています。',
      documentEditable,
      hotkeys: windowHotkeys,
      codeWindowFilePath: sessionFilePath ?? undefined,
      codeWindowDocumentId: canvasScope,
    }),
    [
      labelNavigation, labelSession,
      activeCodeBatch,
      instanceCounts,
      sessionId,
      enabled,
      ready,
      activeActions,
      activeCanvasButtonIds,
      activeCodeGuards,
      activeLabelButtons,
      activeMode,
      activeRecordings,
      rawLayout,
      documentEditable,
      firstTeamName,
      isRecording,
      labelSelections,
      primaryAction,
      selectedTimelineLabels,
      canvasScope,
      sessionFilePath,
      statusMessage,
      teamNames,
      windowHotkeys,
    ],
  );

  useEffect(() => {
    syncCodingPanelWindow(codingPanelWindowPayload);
  }, [codingPanelWindowPayload]);

  const saveLayout = useCallback(
    async (
      command: Extract<CodingPanelWindowCommand, { type: 'save-layout' }>,
    ) => {
      if (saveLayoutInFlightRef.current) return;
      saveLayoutInFlightRef.current = true;
      setSessionLayout(command.layout);
      try {
        const savedPath = await saveRuntimeCodeWindowFile(
          command.layout,
          command.saveAs
            ? undefined
            : (command.filePath ?? sessionFilePath ?? undefined),
        );
        if (savedPath) {
          setSessionFilePath(savedPath);
        }
      } finally {
        saveLayoutInFlightRef.current = false;
      }
    },
    [sessionFilePath, setSessionFilePath],
  );

  const handleCodingPanelWindowCommand = useCallback(
    (command: CodingPanelWindowCommand): void => {
      if (command.type === 'request-sync') {
        syncCodingPanelWindow(codingPanelWindowPayload);
        return;
      }

      if (command.type === 'end-label-navigation') {
        setDocumentMode(previous => previous && { ...previous, labelSession: undefined });
        return;
      }
      if (command.type === 'label-step') {
        if (labelSession) onLabelStep?.(command);
        return;
      }
      if (command.type === 'set-live-note' || command.type === 'finish-active-codes') {
        if (!activeCodeBatch || command.batch !== activeCodeBatch ||
            command.documentId !== canvasScope ||
            activeRecordingsRef.current !== activeRecordings) return;
        const time = getCurrentTime();
        if (time === null) return;
        const duration = getCodingDuration() ?? undefined;
        const entries = Object.entries(activeRecordings);
        if (command.type === 'set-live-note') {
          // A name, button or timestamp can all be reused after a restart.
          const matches = entries.filter(([, session]) =>
            session.liveNote?.id === command.note.id && session.source?.scope === canvasScope);
          if (matches.length !== 1) return;
          const [name, session] = matches[0];
          if (getDueAutomaticRecordingEnd(session, time, duration) !== null) return;
          setActiveRecordings({
            ...activeRecordings,
            [name]: { ...session, liveNote: { id: command.note.id, text: command.note.text } },
          });
          return;
        }
        for (const [name, session] of entries) {
          // An elapsed timer has already earned its clip, even if its
          // completion effect is queued behind this keyboard event.
          const due = getDueAutomaticRecordingEnd(session, time, duration);
          completeRecording(name, undefined, due ?? time, due === null ? command.action : 'close');
        }
        // There is no uniquely last Code when several close together.
        if (entries.length > 1) lastRecorded.current = null;
        setActiveLabelButtons({});
        setWarning(null);
        return;
      }

      if (command.type === 'capture-clock') {
        if (command.documentId !== canvasScope || command.sessionId !== sessionId ||
            (command.enabled && (!identity || interrupted)) || Object.keys(activeRecordingsRef.current).length) return;
        select(command.enabled ? identity : undefined);
        setWarning(null);
        return;
      }
      if (enabled && (command.type === 'document-mode' || command.type === 'set-mode') &&
          Object.keys(activeRecordingsRef.current).length) return;
      if (command.type === 'document-mode') {
        if (command.documentId !== canvasScope) return;
        setDocumentMode({ scope: command.documentId, mode: command.mode,
          labelSession: command.mode === 'label' ? crypto.randomUUID() : undefined });
        if (command.mode === 'code' || command.mode === 'label') setActiveMode(command.mode);
        return;
      }
      if (command.type === 'set-mode') {
        setActiveMode(command.mode);
        return;
      }

      if (command.type === 'layout-updated') {
        setSessionLayout(command.layout);
        return;
      }

      if (command.type === 'save-layout') {
        void saveLayout(command);
        return;
      }

      if (command.type === 'hotkey-key-down') {
        onHotkeyKeyDown?.(command.hotkeyId);
        return;
      }

      if (command.type === 'hotkey-key-up') {
        onHotkeyKeyUp?.(command.hotkeyId);
        return;
      }

      if (!documentEditable) return;

      if (
        command.type === 'custom-button-click' ||
        command.type === 'remove-selected-label'
      ) {
        if (command.documentId !== undefined && command.documentId !== canvasScope) return;
        const button = customLayout?.buttons.find(
          (entry) => entry.id === command.buttonId,
        );
        if (button) {
          handleCustomButtonClick(
            button,
            command.type === 'remove-selected-label' ? 'remove' : undefined,
          );
        }
        return;
      }

      if (command.type === 'action-click') {
        const action =
          activeActions.find((entry) => entry.action === command.actionName) ??
          ({
            action: command.actionName,
            types: [],
            results: [],
            groups: [],
          } as ActionDefinition);
        handleActionClick(command.teamName, action);
        return;
      }

      if (command.type === 'label-select')
        handleLabelSelect(
          command.actionName,
          command.groupName,
          command.option,
        );
    },
    [
      activeActions,
      codingPanelWindowPayload,
      labelSession, onLabelStep,
      activeCodeBatch, activeRecordings, setActiveRecordings, completeRecording, getCurrentTime, getCodingDuration,
      enabled, identity, interrupted, select, sessionId, setWarning, activeRecordingsRef,
      canvasScope,
      customLayout?.buttons,
      documentEditable,
      handleActionClick,
      handleCustomButtonClick,
      handleLabelSelect,
      onHotkeyKeyDown,
      onHotkeyKeyUp,
      saveLayout,
      setActiveMode,
    ],
  );

  useCodingPanelCommands(handleCodingPanelWindowCommand);

  const handleOpenDetachedWindow = useCallback((): void => {
    void openCodingPanelWindow().then((opened) => {
      if (opened) {
        syncCodingPanelWindow(codingPanelWindowPayload);
      }
    });
  }, [codingPanelWindowPayload]);

  const getButtonColorByName = useCallback(
    (buttonName: string): string | undefined => {
      if (!customLayout) return undefined;
      const button = customLayout.buttons.find(
        (entry) =>
          runtimeButtonName(entry, teamContext) === buttonName,
      );
      return button?.color;
    },
    [customLayout, teamContext],
  );

  const triggerAction = useCallback(
    (teamName: string, actionName: string, buttonId?: string) => {
      if (!documentEditable) return;
      if (buttonId) {
        // Canvas hotkeys must dispatch the same typed button as a click.
        // In particular, a label hotkey must not start a row with its group name.
        const button = customLayout?.buttons.find(
          (entry) => entry.id === buttonId,
        );
        if (button && (keyboardMode === 'code' || (keyboardMode === 'label' && button.type === 'label'))) handleCustomButtonClick(button);
        return;
      }
      const { team: matchingTeam, action: baseActionName } = classifyActionName(
        actionName,
        teamNames,
      );
      const action =
        activeActions.find((entry) => entry.action === baseActionName) ??
        ({
          action: baseActionName,
          types: [],
          results: [],
          groups: [],
        } as ActionDefinition);
      const configuredButton = customLayout?.buttons.find(
        (entry) =>
          entry.type === 'action' &&
          runtimeButtonName(entry, teamContext) === actionName,
      );

      handleActionClick(
        matchingTeam ?? (teamNames.includes(teamName) ? teamName : ''),
        action,
        actionName,
        configuredButton?.color ?? getButtonColorByName(actionName),
        buttonId,
        configuredButton?.leadTimeSeconds,
        configuredButton?.lagTimeSeconds,
        configuredButton?.recordingMode,
        configuredButton?.extendOnRepeat,
      );
    },
    [
      keyboardMode,
      activeActions,
      customLayout?.buttons,
      getButtonColorByName,
      documentEditable,
      handleActionClick,
      handleCustomButtonClick,
      teamContext,
      teamNames,
    ],
  );

  return {
    triggerAction,
    viewProps: {
      instanceCounts,
      documentEditable,
      activeMode,
      customLayout: rawLayout,
      teamContext,
      activeRecordings,
      activeCanvasButtonIds,
      activeCodeGuards,
      primaryAction,
      activeLabelButtons,
      isRecording,
      layoutContainerRef,
      teamNames,
      firstTeamName,
      activeActions,
      getActionLabels,
      labelSelections,
      selectedTimelineLabels,
      statusMessage: documentEditable
        ? statusMessage
        : 'タイムラインの読み込みが完了するまでタグ付けを停止しています。',
      handleLabelSelect: (...args) => {
        if (documentEditable) handleLabelSelect(...args);
      },
      handleCustomButtonClick: (...args) => {
        if (documentEditable) handleCustomButtonClick(...args);
      },
      handleActionClick: (...args) => {
        if (documentEditable) handleActionClick(...args);
      },
      onOpenDetachedWindow: handleOpenDetachedWindow,
    },
  };
};
