import {withLabelReadouts} from '../domain/reportProjection';
import {useStatisticalPush} from './useStatisticalPush';
import {pushRecipient,type StatPush} from '../domain/statisticalPush';
import { collectMovieSlices } from '../domain/reportSlices';
import {filterPreview} from '../domain/archiveActions';
import { pressDynamicSwitch } from '../domain/dynamicSwitches';
import {applyPassiveLabels} from '../domain/passiveLabels';
import {bindDirect,sameRecordingInputs,presentDirect,planDirect,withChanges,withGroups} from '../domain/nativeLinks/direct';
import { preserveLockedPositions } from '../../../../../types/settings/lockedPosition';
import {usePopulateCodeRows} from './usePopulateCodeRows';
import { useRecordingNotes } from './useRecordingNotes';
import { useWriterReferences, type WriterGroup } from './useWriterReferences';
import { useAdditionalWriter, type WriterSession } from './useAdditionalWriter';
import { useLinkedLabels } from './useLinkedLabels';
import { selectRecordingLabel } from '../domain/selectRecordingLabel';
import { projectLinkedLabels } from '../domain/linkedLabelWindow';
import { useDocumentSwitches } from './useDocumentSwitches';
import { useRuntimeCodeWindowDocument } from './useRuntimeCodeWindowDocument';
import { durationMovie, liveDurationOutputs, percentagePreviews, scalarPreviews } from '../domain/reportMetrics';
import { periodReadings } from '../domain/periodLabels';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../../../types/ipc/analysisWindow';
import { canvasTotals, collectInstanceCounts, liveButtonCounts, matchesCount } from '../domain/instanceCounts';
import { getDueAutomaticRecordingEnd } from '../domain/automaticRecording';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { useLinkedInput } from './useLinkedInput';
import { useCaptureCodingClock } from './useCaptureCodingClock';
import { runtimeButtonName } from '../domain/runtimeButtonName';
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
interface UseEnhancedCodePanelControllerResult {
  additional: ReturnType<typeof useAdditionalWriter>;
  receive: (command:CodingPanelWindowCommand) => void;
  recording: () => boolean;
  triggerAction: (
    teamName: string,
    actionName: string,
    buttonId?: string,
  ) => void;
  viewProps: EnhancedCodePanelViewProps;
}

// Optional inputs are absent on auxiliary recording surfaces. Fresh empty
// arrays would invalidate the full document payload on every playback frame.
const emptySelection: string[] = [];
const emptyLabels: NonNullable<EnhancedCodePanelProps['selectedTimelineLabels']> = [];
const emptyKeys: NonNullable<EnhancedCodePanelProps['windowHotkeys']> = [];

export const useEnhancedCodePanelController = ({
  codingTime,
  codingDiscontinuity,
  codingSeekPending,
  captureSource,
  codingDuration,
  timeline, timelineRows, onMovie,
  recordingTargets,
  prepareCapturePair,
  documentEditable = true,
  documentRevision = 0,
  addTimelineData,
  populateCodeRows,
  bindRecordingNote,
  teamNames,
  firstTeamName,
  selectedIds = emptySelection,
  selectedTimelineLabels = emptyLabels,
  onApplyLabels,
  windowHotkeys = emptyKeys,
  onHotkeyKeyDown,
  onHotkeyKeyUp,
  onActiveLayoutChange,
  onRecordingLayoutChange,
  labelNavigation, onLabelStep,
}: EnhancedCodePanelProps, peer?: WriterSession, registry?: WriterGroup): UseEnhancedCodePanelControllerResult => {
  const { activeActions } = useActionPreset();
  const { settings } = useSettings();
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

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const setWarning = useCallback((message: string | null): void => {
    setStatusMessage(message);
  }, []);
  const runtime = useRuntimeCodeWindowDocument(
    activeRecordingsRef,
    setWarning,
    peer,
  );
  const {setSessionLayout, canvasGeneration, saveLayout} = runtime;
  const { sessionLayout, sessionFilePath } = runtime;
  const rawLayout = sessionLayout ?? settingsLayout;
  const direct=useMemo(()=>bindDirect(runtime.verified,sessionLayout),[runtime.verified,sessionLayout]);

  // Opening another file creates a new runtime identity, even for copied
  // templates with shared layout/button IDs. Editing or Save As keeps it.
  const canvasScope = peer?.token ?? (rawLayout
    ? JSON.stringify([canvasGeneration, rawLayout.id])
    : undefined);
  const destinations=peer?undefined:recordingTargets?.choices;
  const bound=useMemo(()=>peer?.target?recordingTargets?.bind(peer.target):undefined,[peer?.target,recordingTargets]);
  const additional = useAdditionalWriter(documentRevision, documentEditable && !peer, canvasScope, sessionFilePath, setWarning, runtime.activeFile, runtime.additionalFiles, destinations);
  const {writers} = additional;
  const recordingIds = useMemo(
    () =>
      Object.values(activeRecordings).flatMap(({ source }) =>
        source && source.scope === canvasScope ? [source.buttonId] : [],
      ),
    [activeRecordings, canvasScope],
  );
  const { activeMode, setActiveMode, actionLinks } = useCodePanelSettings(
    peer ? undefined : settings.codingPanel,
  );
  const [documentMode, setDocumentMode] = useState<{labelSession?: string; scope:string; mode:'code'|'label'|'edit'|'report'}>();
  const keyboardMode =
    documentMode && documentMode.scope === canvasScope
      ? documentMode.mode
      : peer
        ? peer.file.layout.report
          ? 'report'
          : 'code'
        : rawLayout?.report
          ? 'report'
          : direct || rawLayout?.nativeDraft?.isReadOnly
            ? 'code'
            : rawLayout?.nativeDraft
              ? 'edit'
              : activeMode;
  const { enabled, matches, interrupted, sessionId, current, getCurrentTime, select, identity, last, ready } =
    useCaptureCodingClock(
      captureSource,
      // An opened local document can own a Code interval without any
      // native metadata or Toggle. Offer the clock, never opt in on open.
      keyboardMode === 'code' && (rawLayout?.nativeDraft ||
        rawLayout?.buttons.some(b => b.type === 'toggle') ||
        sessionLayout?.buttons.some(b => b.type === 'action'))
        ? canvasScope : undefined,
      documentRevision,
      codingTime,
      !documentEditable,
    );
  const { switches, flip, current: switchesCurrent, snapshot: heldSwitches } = useDocumentSwitches(
    rawLayout, canvasScope, documentRevision, keyboardMode === 'code', sessionId, enabled,
  );
  const activeCanvasButtonIds = useMemo(
    () => switches.length ? [...recordingIds, ...switches] : recordingIds,
    [recordingIds, switches],
  );
  const activeCodeGuards = useMemo(
    () => Object.values(activeRecordings).flatMap(({ source }) =>
      source?.codeGuard && source.scope === canvasScope
        ? [{ buttonId: source.buttonId, guard: source.codeGuard }] : []),
    [activeRecordings, canvasScope],
  );
  const periodLabels = useMemo(
    () => documentEditable ? periodReadings(rawLayout, timeline) : undefined,
    [documentEditable, rawLayout, timeline],
  );
  const verifiedStandalone=useMemo(()=>!!runtime.verified && !!sessionLayout?.nativeDraft && !sessionLayout.nativeDraft.links.length &&
    sameRecordingInputs(runtime.verified,sessionLayout),[runtime.verified,sessionLayout]);
  const inference=keyboardMode==='code'?direct:undefined;
  const writerBinding = useMemo(() => inference ??
    (verifiedStandalone && sessionLayout ? { standalone: sessionLayout } : undefined),
    [inference, verifiedStandalone, sessionLayout]);
  const scripted = useMemo(
    () => withLabelReadouts(rawLayout,presentDirect(resolveRecordingLayout(rawLayout, activeCanvasButtonIds, undefined, activeCodeGuards, periodLabels,
      inference ?? verifiedStandalone, undefined, activeRecordings),
      inference,activeCanvasButtonIds,activeRecordings), keyboardMode==='label'?direct:undefined),
    [keyboardMode,direct,rawLayout, activeCanvasButtonIds, activeCodeGuards, periodLabels,inference,activeRecordings,verifiedStandalone],
  );
  const customLayout = scripted.layout;
  const instanceCounts = useMemo(() => {
    if (!timeline || !documentEditable) return;
    const results = collectInstanceCounts(scripted, timeline, teamContext, 'canvas', timelineRows);
    const counts = liveButtonCounts(results);
    for (const value of liveDurationOutputs(scripted, timeline)) counts.push(value);
    // Movie and event totals are presentation only and never enter cross-window signals.
    const previews = canvasTotals(results);
    for (const buttonId of scripted.actions?.movies.keys() ?? []) {
      const row=filterPreview(scripted.actions,buttonId,timeline)?.row;
      if(row)previews.push({buttonId,count:row.count});
    }
    for (const row of collectMovieSlices(scripted, timeline, undefined, timelineRows)) {
      if (!row.issue) previews.push({buttonId: row.filter.buttonId, count: row.items.length});
    }
    previews.push(...percentagePreviews(scripted,timeline));
    previews.push(...scalarPreviews(scripted, timeline, timelineRows));
    if (results.length || counts.length || previews.length) return {
      signals: counts,
      canvas: previews.length ? [...counts, ...previews] : counts,
    };
  }, [documentEditable, scripted, teamContext, timeline, timelineRows]);

  useEffect(() => {
    onActiveLayoutChange?.(customLayout);
  }, [customLayout, onActiveLayoutChange]);

  const { labelSelections, labelSelectionsRef, updateLabelSelections } =
    useLabelSelections();
  const labelSession = documentEditable && !isRecording && keyboardMode === 'label' &&
    documentMode?.scope === canvasScope ? documentMode?.labelSession : undefined;
  useLayoutEffect(() => {
    const buttons = documentEditable && (keyboardMode === 'code' || keyboardMode === 'label') ?
      (customLayout?.buttons ?? []).filter(b => !scripted.unavailable.has(b.id)) : [];
    onRecordingLayoutChange?.({labelSession, scope:canvasScope, buttons, labelMode: keyboardMode === 'label'});
  }, [canvasScope, customLayout, documentEditable, keyboardMode, labelSession, onRecordingLayoutChange, scripted]);
  const recentActionsRef = useRef<string[]>([]);
  const lastRecorded = useRef<RecordedCodeInstance | null>(null);
  useLayoutEffect(() => {
    lastRecorded.current = null;
  }, [canvasScope, documentEditable, documentRevision]);
  const [activeLabelButtons, setActiveLabelButtons] = useState<
    Record<string, boolean>
  >({});
  const layoutContainerRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    lastRecorded.current = null;
  }, [enabled]);
  useLayoutEffect(() => {
    // A failed close temporarily disables editing without replacing the
    // timeline. Only a new document revision invalidates pending intervals.
    activeRecordingsRef.current = {};
    setActiveRecordings({});
    labelSelectionsRef.current = {};
    updateLabelSelections({});
    recentActionsRef.current = [];
    setActiveLabelButtons({});
    setPrimaryAction(null);
  }, [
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
  const {prompt, onOpen, onClose, answer} = useRecordingNotes({
    scope:canvasScope, revision:documentRevision,
    activeRecordingsRef, setActiveRecordings, bindRecordingNote, setWarning,
  });
  const writePassive = useCallback((time:number)=>{
    const plan=scripted.passive;
    if (!canvasScope || !plan || !documentEditable || keyboardMode!=='code')return;
    const held=heldSwitches(), duration=getCodingDuration() ?? undefined;
    setActiveRecordings(prev=>applyPassiveLabels(plan,prev,canvasScope,time,held,scripted.unavailable,duration));
  },[canvasScope,scripted,documentEditable,keyboardMode,heldSwitches,getCodingDuration,setActiveRecordings]);
  const labelOnOpen = useCallback((...args:Parameters<typeof onOpen>)=>{
    const session=args[1];
    if (session.source && session.source.scope===canvasScope && scripted.passive?.codes.has(session.source.buttonId))
      writePassive(session.startTime);
    onOpen(...args);
  },[canvasScope,scripted.passive,writePassive,onOpen]);
  const completeRecording = useRecordingCompletion({
    onClosed:onClose,
    activeRecordingsRef,
    getCodingDuration,
    addTimelineData,
    mergeOverlaps: rawLayout?.nativeDraft?.mergeInstancesDuringCoding === true &&
      !rawLayout.nativeDraft.omittedWindowFields.includes('m_mergeInstancesDuringCoding'),
    lastRecorded,
    getCurrentTime,
    labelSelectionsRef,
    updateLabelSelections,
    setPrimaryAction,
    recentActionsRef,
    setActiveRecordings,
  });

  useLayoutEffect(() => {
    if (!enabled || matches || !documentEditable) return;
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
    documentEditable ? current : null,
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
    onCodeOpened:labelOnOpen,
    getCodingDuration,
    pushClock: {
      current,
      revision: documentRevision,
      layout: rawLayout,
      clock: enabled ? identity : 'playhead',
      capture: enabled,
      usable: documentEditable && keyboardMode === 'code' &&
        (enabled ? matches : !codingDiscontinuity),
      captureId: captureSource?.id,
      phase: captureSource?.phase,
    },
    linkLayout: rawLayout,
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

  const linkedInput = useLinkedInput(
    rawLayout, canvasScope, documentRevision, activeRecordings, enabled, identity,
    keyboardMode === 'code' && activeMode === 'code' && documentEditable && ready,
    !!codingSeekPending,
    inference || verifiedStandalone ? switches : undefined,
    scripted.recordingRoutes,
  );
  const pending=useMemo(()=>({releases:new Map<string,number>(),last:-1}),
    [inference,canvasScope,documentRevision,sessionId,enabled,linkedInput.segment]);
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
      if (enabled && getCurrentTime() === null) {
        setWarning('収録時刻が確認できず、直前の入力は記録していません。記録状態を確認してください。');
        return;
      }
      if (activeMode === 'code' && linkedInput.includes(button.id) && !linkedInput.current()) {
        setWarning('記録時刻が確定してからリンク操作をやり直してください。');
        return;
      }
      if (inference?.controlled.has(button.id)) {
        if (inference.readers.has(button.id) && activeRecordingsRef.current !== activeRecordings) return;
        if (operation || activeMode!=='code' || !documentEditable || !canvasScope ||
            (enabled ? !matches : codingDiscontinuity)) return;
        const time=getCurrentTime();
        if (time !== null && inference.session.programs.size &&
            Object.values(activeRecordingsRef.current).some(row =>
              getDueAutomaticRecordingEnd(row, time, getCodingDuration() ?? undefined) !== null)) {
          setWarning('記録時間が終了して表示が変わったため、直前の入力は記録していません。');
          return;
        }
        const plan=time===null||scripted.unavailable.has(button.id)||
          (pending.releases.size && time<pending.last) ? undefined :
          planDirect(inference.session,{scope:canvasScope,id:button.id,time,
            duration:getCodingDuration(),sessions:activeRecordingsRef.current,labels:labelSelectionsRef.current},pending.releases);
        if (!plan||time===null){
          setWarning('原本の連動先・時刻・記録状態を確定できないため、操作を停止しました。');
          return;
        }
        pending.last=time;
        pending.releases=plan.pending;
        setWarning(null);
        setActiveRecordings(active=>withChanges(active,plan.prior));
        updateLabelSelections(labels=>withGroups(labels,plan.prior));
        for(const row of plan.prior)if(row.end!==undefined)completeRecording(row.name,undefined,row.end);
        if(plan.added.length){
          setActiveRecordings(active=>withChanges(active,plan.added,plan.opening));
          updateLabelSelections(labels=>withGroups(labels,plan.added));
          // The displaced interval has already closed. Observe the resulting
          // active set once, at the input clock (not the lead-adjusted start).
          if (scripted.passive) writePassive(time);
          setPrimaryAction(plan.added[plan.added.length-1].name);
          recentActionsRef.current=[...recentActionsRef.current,...plan.added.map(row=>row.name)].slice(-11);
        }
        return;
      }
      if (button.type === 'native' && scripted.actions?.switches.has(button.id)) {
        if (documentEditable && canvasScope && keyboardMode==='code' && !operation) {
          const held = flip(button.id, scripted.actions.switches);
          if (held?.includes(button.id) && scripted.passive?.toggles?.has(button.id)) {
            const time = getCurrentTime();
            if (time !== null) writePassive(time);
          }
        }
        return;
      }
      const paired = (button.type === 'native' || button.type === 'movie') &&
        scripted.slices?.get(button.id)?.movie;
      const filtered = button.type === 'native' && scripted.actions?.movies.has(button.id);
      const preview = button.type === 'native' && scripted.clipPreviews?.has(button.id);
      const duration = button.type === 'native' && scripted.metrics?.get(button.id)?.durationAction === 'movie';
      if (button.type === 'movie' || preview || filtered || paired || duration) {
        // A deliberate review gesture only. Never feed a movie into the
        // recording path, including when another writer owns an interval.
        if (keyboardMode !== 'code' || operation || !documentEditable ||
            !timeline || !switchesCurrent() || (!duration && !paired && !filtered && !scripted.reportOnly?.has(button.id))) return;
        const slice = paired ? collectMovieSlices(scripted, timeline, button.id, timelineRows)[0] : undefined;
        const displayed = duration
          ? durationMovie(scripted, timeline, button.id)
          : paired
            ? slice?.filter
            : filtered
              ? filterPreview(scripted.actions,button.id,timeline)?.movie
              : collectInstanceCounts(scripted, timeline, teamContext, true, timelineRows)
                  .find(entry => entry.buttonId === button.id && entry.reportOnly);
        const result = displayed?.movieSelection ?? displayed;
        if (!result || displayed?.issue || (slice && slice.issue) || (preview && !displayed?.archivePreview) || !result.count || result.count > MAX_ANALYSIS_REVIEW_IDS) {
          setWarning('再生する場面数を Report で確認してください。');
          return;
        }
        // A row filter alone loses the temporal intersection or LIMIT.
        const scenes = slice ? slice.items : timeline.filter(item => matchesCount(item, result));
        if (scenes.length !== result.count || scenes.some(item => !item.id) ||
            new Set(scenes.map(item => item.id)).size !== scenes.length) return;
        if (isRecording || enabled || !onMovie?.(scenes))
          setWarning('収録・記録と同期調整を終えてから場面を再生してください。');
        else setWarning(null);
        return;
      }
      if (button.type === 'native' || button.type === 'inactive') return;
      if (button.type === 'toggle') {
        if (!documentEditable || !canvasScope || keyboardMode !== 'code' || operation ||
            scripted.unavailable.has(button.id)) return;
        const choice = scripted.dynamic?.switches.get(button.id);
        if (choice && scripted.dynamic) {
          const time = getCurrentTime();
          if (time === null || !switchesCurrent() ||
              activeRecordingsRef.current !== activeRecordings) return;
          const next = pressDynamicSwitch(scripted.dynamic, button.id, canvasScope,
            time, activeRecordings, heldSwitches(), getCodingDuration() ?? undefined);
          if (next && flip(button.id, undefined, choice.peers) && next !== activeRecordings)
            setActiveRecordings(next);
          return;
        }
        const held=flip(button.id);
        if (held?.includes(button.id) && scripted.passive) {
          const time=getCurrentTime();
          if(time!==null)writePassive(time);
        }
        return;
      }
      // Reject stale activations while the canvas is in Edit or Report mode.
      if (scripted.recordingRoutes && keyboardMode !== 'code' && button.nativeOrigin &&
          (button.type === 'action' || scripted.recordingRoutes.has(button.id))) return;
      const status = scripted.statuses.get(button.id);
      const guard = status?.status === 'resolved' ? status.effects.codeGuard : undefined;
      const activationRules = status?.status === 'resolved' ? status.effects.activationRules : undefined;
      if ((guard || activationRules) && keyboardMode !== 'code') return;
      if (status?.status === 'resolved' && status.effects.stateDependent) {
        // Input can arrive before React commits the previous Stop. Never let
        // an old title fall through to the native last-recorded label path.
        const live = Object.values(activeRecordingsRef.current);
        if (
          !live.length ||
          !switchesCurrent() ||
          live.length !== recordingIds.length ||
          live.some(
            ({ source }) =>
              !source ||
              source.scope !== canvasScope ||
              !recordingIds.includes(source.buttonId),
          )
        )
          return;
        if (button.type === 'label' && live.some(s => s.automatic)) {
          // An automatic interval may already be due before the render that
          // removes it. Never apply a stale conditional label to this set.
          const position = getCurrentTime();
          const duration = getCodingDuration() ?? undefined;
          if (position === null || live.some(session =>
            getDueAutomaticRecordingEnd(session, position, duration) !== null)) return;
        }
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
        handleResolvedButtonClick(effectiveButton, operation, guard, activationRules);
    },
    [
      activeMode,
      keyboardMode,
      isRecording,
      scripted,
      flip, writePassive, switchesCurrent, heldSwitches, activeRecordings, recordingIds, documentEditable, timeline, timelineRows, teamContext, onMovie,
      canvasScope,
      activeRecordingsRef,
      completeRecording,
      setWarning,
      customLayout,
      handleResolvedButtonClick,
      linkedInput, inference, matches, codingDiscontinuity,pending,setActiveRecordings,updateLabelSelections,labelSelectionsRef,setPrimaryAction,
      rawLayout,
      getCodingDuration,
      enabled,
      getCurrentTime,
    ],
  );

  const otherOpenFiles = useCallback(
    () => peer?.binding.protectedFiles() ?? [...runtime.additionalFiles.current],
    [peer, runtime.additionalFiles],
  );
  const { document: reader, open: openLinked, close: closeLinked, current: linkedCurrent } =
    useLinkedLabels(keyboardMode === 'code' && !peer?.hidden ? sessionLayout : null,
      canvasScope, documentRevision, sessionFilePath, setWarning, otherOpenFiles);
  const statPress=useCallback((op:StatPush,commit:boolean)=>{
    if(!sessionLayout||!customLayout||!peer||peer.hidden||peer.target||!documentEditable||
      keyboardMode!=='code'||activeMode!=='code'||!ready||!switchesCurrent()||
      (enabled?!matches:codingDiscontinuity)||prompt||activeRecordingsRef.current!==activeRecordings)return false;
    const target=pushRecipient(op,sessionLayout,customLayout,recordingIds,scripted.unavailable);
    if(!target||target.type==='action'&&runtimeButtonName(target,teamContext)!==op.name)return false;
    if(commit)handleCustomButtonClick(target);
    return true;
  },[sessionLayout,customLayout,peer,documentEditable,keyboardMode,activeMode,ready,switchesCurrent,
    enabled,matches,codingDiscontinuity,prompt,activeRecordingsRef,activeRecordings,recordingIds,
    scripted.unavailable,teamContext,handleCustomButtonClick]);
  // Keep the published handler stable across clock frames. Source and
  // recording identity are still checked at dispatch by the registry.
  const pressRef=useRef(statPress);
  useLayoutEffect(()=>{pressRef.current=statPress;},[statPress]);
  const publishPress=useCallback((op:StatPush,commit:boolean)=>pressRef.current(op,commit),[]);
  const stat=useStatisticalPush(!peer&&!recordingTargets&&keyboardMode==='report'&&documentEditable?sessionLayout:null,documentRevision,registry);
  const {conflict, chooseSource, referenceBadge, writerVisible, linkedLabels: projection, reference, current: referenceCurrent, setOpen:setWriterOpen}=useWriterReferences({
    direct: writerBinding,
    group: registry, push:peer && !prompt && (enabled?matches:!codingDiscontinuity)?publishPress:undefined, writerKey: peer?.token, hidden:peer?.hidden, revision:documentRevision,
    layout:sessionFilePath ? sessionLayout : null, scope:canvasScope, path:sessionFilePath ?? undefined,
    enabled:keyboardMode==='code' && activeMode==='code' && documentEditable && ready,
    active:activeCanvasButtonIds, guards:activeCodeGuards, counts:instanceCounts?.signals,
    recordings:activeRecordings, latest:activeRecordingsRef, switchesCurrent,
    now:getCurrentTime, duration:getCodingDuration, reader,
  });
  usePopulateCodeRows(
    keyboardMode === 'code' && sessionLayout && writerVisible
      ? JSON.stringify([
          canvasScope,
          documentRevision,
          peer?.target,
          enabled ? 'capture' : 'code',
        ])
      : undefined,
    customLayout,
    scripted.unavailable,
    documentEditable ? populateCodeRows : undefined, teamContext,
  );
  // End/cancel and live notes belong to the writer, never to the peer.
  const activeCodeBatch = useMemo(() => {
    if (!canvasScope || keyboardMode !== 'code' || !documentEditable || !ready ||
        !isRecording || Object.values(activeRecordings).some(
          session => session.source?.scope !== canvasScope,
        )) return;
    return crypto.randomUUID();
  }, [activeRecordings, canvasScope, documentEditable, isRecording, keyboardMode, ready, switches, rawLayout]);
  // A peer-only change invalidates linked presses without cancelling a note.
  const linkedLabels = useMemo(() => projection && reference && activeCodeBatch
    ? {...projection, batch:crypto.randomUUID()} : projection,
    [projection,reference,activeCodeBatch]);

  const conflictMessage = conflict && keyboardMode === 'code' && activeMode === 'code'
    ? `「${conflict}」と同名の窓があるため参照できません。参照先を選ぶか、重複した窓を閉じてください。`
    : null;
  const codingPanelWindowPayload = useMemo(
    (): CodingPanelWindowSyncPayload => ({
      writerView: peer?.view,
      verifiedStandalone:verifiedStandalone?true:undefined,
      inferredNativeLinks:direct?true:undefined,
      observerReady:rawLayout?.nativeDraft && (scripted.passive || scripted.observedLabels?.size) ? true : undefined,
      statisticalPush:stat?.actions,
      referenceBadge,
      timelineRevision: documentRevision,
      destinations,
      recordingTarget:bound && {name:bound.name,...bound.history},
      writers,
      linkedLabels: activeMode === 'code' && keyboardMode === 'code' ? linkedLabels : undefined,
      labelNavigation: labelSession ? labelNavigation : undefined,
      activeCodeBatch,
      linkedInputBatch: linkedInput.batch,
      linkedSeekSequence: linkedInput.seekSequence,
      codeNoteRequest:documentEditable && keyboardMode === 'code' ? prompt : undefined,
      instanceCounts: instanceCounts?.canvas,
      captureClock: sessionId ? { sessionId, enabled, ready } : undefined,
      activeMode,
      customLayout: rawLayout,
      teamNames,
      firstTeamName,
      activeActions,
      activeRecordings,
      activeCanvasButtonIds,
      activeCodeGuards,
      periodLabels,
      primaryAction,
      activeLabelButtons,
      isRecording,
      labelSelections,
      selectedTimelineLabels,
      statusMessage: documentEditable
        ? statusMessage ?? conflictMessage
        : 'タイムラインの読み込みが完了するまでタグ付けを停止しています。',
      documentEditable,
      hotkeys: windowHotkeys,
      codeWindowFilePath: sessionFilePath ?? undefined,
      codeWindowDocumentId: canvasScope,
      codeWindowResumeMode: peer ? keyboardMode : documentMode?.scope === canvasScope ? documentMode?.mode : undefined,
    }),
    [
      documentRevision, peer, destinations, bound, writers, referenceBadge, linkedLabels, keyboardMode, labelNavigation, labelSession,
      linkedInput.batch, linkedInput.seekSequence, activeCodeBatch, prompt,direct,verifiedStandalone,scripted.passive,scripted.observedLabels,stat,
      instanceCounts,
      sessionId,
      enabled,
      ready,
      activeActions,
      activeCanvasButtonIds,
      activeCodeGuards,
      periodLabels,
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
      documentMode,
      sessionFilePath,
      statusMessage, conflictMessage,
      teamNames,
      windowHotkeys,
    ],
  );

  useLayoutEffect(() => {
    if (!peer?.hidden) syncCodingPanelWindow(codingPanelWindowPayload);
  }, [codingPanelWindowPayload, peer]);

  const handleCodingPanelWindowCommand = useCallback(
    (command: CodingPanelWindowCommand): void => {
      if (command.type === 'request-sync') {
        setWriterOpen(true);
        syncCodingPanelWindow(codingPanelWindowPayload);
        return;
      }

      // Only the owner's loaded document can grant editing. Report reads
      // and recording to the match remain available in a read-only window.
      if (rawLayout?.nativeDraft?.isReadOnly &&
          (command.type === 'layout-updated' || command.type === 'save-layout' ||
           (command.type === 'document-mode' && command.mode === 'edit'))) return;
      if (peer) {
        // Auxiliary views have no menu, path selection authority or Label
        // editing cursor. A stale input must not record behind Edit/Report.
        if (command.type === 'document-mode') {
          if (
            command.mode === 'label' ||
            (command.mode !== 'code' &&
              Object.keys(activeRecordingsRef.current).length)
          )
            return;
        } else if (
          command.type === 'layout-updated' ||
          command.type === 'save-layout'
        ) {
          if (
            !documentEditable ||
            (keyboardMode !== 'edit' && keyboardMode !== 'report') ||
            command.documentId !== canvasScope ||
            command.layout.id !== rawLayout?.id ||
            Object.keys(activeRecordingsRef.current).length
          )
            return;
          if (command.type === 'layout-updated') {
            peer.binding.dirty = true;
            peer.binding.revision++;
          }
        } else if (keyboardMode !== 'code') return;
      }
      if (command.type==='statistical-push') {
        if (peer || !stat || command.documentId!==canvasScope || keyboardMode!=='report' || !documentEditable) return;
        setWarning(stat.run(command.ticket)?null:'記録先の窓・状態が変わりました。対象を確認してください。');
        return;
      }
      if(command.type==='prepare-capture-pair'){
        if(!peer && !writers && documentEditable && keyboardMode==='code' && !recordingTargets &&
          command.documentId===canvasScope && captureSource?.phase==='recording' && command.sessionId===captureSource.id &&
          !prepareCapturePair?.(captureSource.packagePath))setWarning('この収録パッケージには記録先を追加できません。');
        return;
      }
      if(command.type==='writer-history'){
        if(!bound || !documentEditable || command.documentId!==canvasScope ||
            Object.keys(activeRecordingsRef.current).length)return;
        if(bound.move(command.direction))lastRecorded.current=null;
        return;
      }
      if (command.type === 'select-label-source') {
        if (command.documentId === canvasScope && keyboardMode === 'code' && activeMode === 'code' &&
            documentEditable && reader && linkedCurrent.current === reader && reader.token === command.token)
          chooseSource(command.name, command.id);
        return;
      }
      if (command.type === 'open-linked-labels') {
        if (command.documentId === canvasScope && keyboardMode === 'code') void openLinked();
        return;
      }
      if (command.type === 'close-linked-labels') {
        closeLinked(command.token);
        return;
      }
      if (command.type === 'linked-label') {
        // Accept an identity only. Resolve the actual label again at the
        // package owner and never fall back to the most recent closed row.
        if (!activeCodeBatch || command.batch !== (linkedLabels?.batch ?? activeCodeBatch) || !linkedLabels ||
            linkedCurrent.current !== reader || !referenceCurrent() || linkedLabels.token !== command.token ||
            !rawLayout || !canvasScope || keyboardMode !== 'code' || activeMode !== 'code' ||
            activeRecordingsRef.current !== activeRecordings || !switchesCurrent()) return;
        const now = getCurrentTime();
        if (now === null || !Number.isFinite(now)) return;
        const duration = getCodingDuration() ?? undefined;
        const expired = new Set(
          Object.keys(activeRecordings).filter(
            (key) =>
              getDueAutomaticRecordingEnd(
                activeRecordings[key],
                now,
                duration,
              ) !== null,
          ),
        );
        const sessions = Object.keys(activeRecordings).filter(
          (key) =>
            !expired.has(key) && activeRecordings[key].labelGate !== 'blocked',
        );
        if (!sessions.length) return;
        const view = projectLinkedLabels(rawLayout, linkedLabels.layout, activeCanvasButtonIds, activeCodeGuards, instanceCounts?.signals, reference, writerBinding);
        const label = view?.layout?.buttons.find(b => b.id === command.buttonId);
        if (!view || !label || view.unavailable.has(label.id) ||
            label.type !== 'label' || !label.labelValue) return;
        if (expired.size) {
          // Recheck the visible value without expired sources. Never deliver
          // a different state-dependent label from the one the operator saw.
          const retired = new Set(
            [...expired].map((key) => activeRecordings[key].source?.buttonId),
          );
          const live = projectLinkedLabels(
            rawLayout,
            linkedLabels.layout,
            activeCanvasButtonIds.filter((id) => !retired.has(id)),
            activeCodeGuards.filter((g) => !retired.has(g.buttonId)),
            instanceCounts?.signals,
            reference,
            writerBinding,
          );
          const current = live?.layout?.buttons.find((b) => b.id === label.id);
          if (
            !current ||
            live?.unavailable.has(label.id) ||
            current.type !== 'label' ||
            current.name !== label.name ||
            current.labelValue !== label.labelValue
          )
            return;
        }
        selectRecordingLabel(sessions, label.name || undefined, label.labelValue, updateLabelSelections, setActiveRecordings);
        setWarning(null);
        return;
      }
      if (command.type === 'end-label-navigation') {
        setWriterOpen(false);
        closeLinked();
        setDocumentMode(previous => previous && { ...previous, labelSession: undefined });
        return;
      }
      if (command.type === 'label-step') {
        if (labelSession) onLabelStep?.(command);
        return;
      }
      if (command.type === 'answer-code-note') {
        if (command.documentId===canvasScope && documentEditable && keyboardMode==='code')
          answer(command.note);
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
        let closed=0;
        for (const [name, session] of entries) {
          // An elapsed timer has already earned its clip, even if its
          // completion effect is queued behind this keyboard event.
          const due = getDueAutomaticRecordingEnd(session, time, duration);
          if (command.action==='close' && due===null && session.blockDeactivateAll) continue;
          closed++;
          completeRecording(name, undefined, due ?? time, due === null ? command.action : 'close');
        }
        // There is no uniquely last Code when several close together.
        if (closed > 1) lastRecorded.current = null;
        if (closed === entries.length) setActiveLabelButtons({});
        setWarning(
          closed < entries.length
            ? '全終了の対象外のコードは記録を継続しています。'
            : null,
        );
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

      if (
        (command.type === 'layout-updated' || command.type === 'save-layout') &&
        command.documentId !== undefined &&
        command.documentId !== canvasScope
      )
        return;
      if (command.type === 'layout-updated') {
        setSessionLayout(preserveLockedPositions(rawLayout,command.layout));
        return;
      }

      if (command.type === 'save-layout') {
        void saveLayout({...command,layout:preserveLockedPositions(rawLayout,command.layout)});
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
        // A count may have changed while the floating window was painting.
        // Never substitute the new value for one the operator did not see.
        if (button) {
          if (command.type === 'custom-button-click' && (
            (command.linkedInputBatch !== undefined && command.linkedInputBatch !== linkedInput.batch) ||
            (keyboardMode !== 'label' && linkedInput.includes(button.id) &&
              (!linkedInput.batch || command.documentId !== canvasScope ||
               command.linkedInputBatch !== linkedInput.batch ||
               activeRecordingsRef.current !== activeRecordings))
          )) {
            setWarning('記録対象または時計が変更されました。状態を確認してもう一度押してください。');
            return;
          }
          // A floating window may still show the previous selector. Captions
          // can coincide, so bind the press to the full recording snapshot.
          // The graph can dispatch state-dependent labels indirectly.
          // An old press must not migrate to another recording or branch.
          const observed = rawLayout?.nativeDraft && scripted.passive?.toggles?.has(button.id);
          const observedLabel = scripted.observedLabels?.has(button.id);
          if (observedLabel && !activeCodeBatch) return;
          if ((inference?.controlled.has(button.id) || observed || observedLabel) &&
              (command.documentId !== canvasScope || command.switchBatch !== activeCodeBatch ||
               activeRecordingsRef.current !== activeRecordings || !switchesCurrent())) return;
          if (scripted.dynamic?.switches.has(button.id) &&
              (!activeCodeBatch || command.switchBatch !== activeCodeBatch ||
               command.documentId !== canvasScope)) return;
          const title = periodLabels?.some(row => row.buttonId === button.id) ? button.labelValue : undefined;
          const group = periodLabels?.some(row => row.buttonId === button.id && row.phaseCounts)
            ? button.name : undefined;
          if (command.periodTitle !== title || command.periodGroup !== group) return;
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
      activeCanvasButtonIds, activeCodeGuards, periodLabels, activeMode, keyboardMode, rawLayout,
      writerBinding, inference,peer,stat,writers,prepareCapturePair,captureSource,recordingTargets,bound, switchesCurrent, linkedLabels, linkedCurrent, openLinked, closeLinked, updateLabelSelections, referenceCurrent, reference, reader, chooseSource, setWriterOpen, instanceCounts,
      labelSession, onLabelStep,
      linkedInput, activeCodeBatch, scripted.dynamic, scripted.passive, scripted.observedLabels, answer, activeRecordings, setActiveRecordings, completeRecording, getCurrentTime, getCodingDuration,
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

  useCodingPanelCommands(command => {
    if (command.type === 'writer-foreground') {
      const active = additional.sessions.find(s => s.view === command.view && !s.hidden);
      if (active && (command.active || registry?.foreground()?.key === active.token))
        registry?.focus(command.active ? active.token : undefined);
      return;
    }
    if (command.type==='writer-closed') {
      const closed = additional.sessions.find(s => s.view === command.view);
      if (closed && registry) {
        if (registry.foreground()?.key === closed.token) registry.focus();
        registry.publish(closed.token);
      }

    }
    if (!additional.route(command)) handleCodingPanelWindowCommand(command);
  }, !peer);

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
    additional,
    recording: () => Object.keys(activeRecordingsRef.current).length > 0,
    receive: handleCodingPanelWindowCommand,
    viewProps: {
      instanceCounts: instanceCounts?.canvas,
      documentEditable,
      activeMode,
      customLayout: rawLayout,
      recordingProjection: scripted,
      teamContext,
      activeRecordings,
      activeCanvasButtonIds,
      activeCodeGuards,
      periodLabels,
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
        ? statusMessage ?? conflictMessage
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
