import { nextLabelCode } from '../domain/linkedLabelOperation';
import {localGuards} from '../../../../../types/settings/workingBehavior';
import { initialStartLabels, transitionLabels } from '../domain/transitionLabels';
import { recordingPolicy } from '../domain/recordingGuards';
import { independentStarts, type StartPlan } from '../../../../../types/settings/independentStarts';
import { acceptsRecordingLabel, getDueAutomaticRecordingEnd } from '../domain/automaticRecording';
import { usePushSequence, type PushClock } from './usePushSequence';
import { linkedLabel } from '../domain/linkedLabel';
import { selectRecordingLabel } from '../domain/selectRecordingLabel';
import type { ActivationRules } from '../../../../../shared/codeWindowScript/activationLabel';
import { authoredProgram } from '../domain/authoredProgram';
import type { RecordingRoute } from '../domain/nativeRecordingEdges';
import { runtimeButtonName, shadowsImportedRow } from '../domain/runtimeButtonName';
import { useCallback } from 'react';
import type {
  ActionDefinition,
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import {
  containsUnresolvedTeamPlaceholder,
  type TeamContext,
} from '../../../../../utils/teamPlaceholder';
import { classifyActionName } from '../../../../../utils/labelExtractors';
import { resolveActionLabelGroups } from '../../../shared/actionLabelGroups';
import type { EffectiveLink } from '../effectiveLinks';
import { useActionButtonInteractions } from './useActionButtonInteractions';
import {
  findSourceRecordingKey,
  type ActiveRecordingSession,
  type RecordedCodeInstance,
} from './useActiveRecordings';
import type { LabelSelectionsMap } from './useLabelSelections';
import type { CompleteRecording } from './useRecordingCompletion';
import { useLabelButtonInteractions } from './useLabelButtonInteractions';

type UseCodePanelInteractionsParams = {
  pushClock?: PushClock;
  recordingRoutes?: ReadonlyMap<string, RecordingRoute>;
  activeMode: 'code' | 'label';
  activeActions: ActionDefinition[];
  teamNames: string[];
  teamContext: TeamContext;
  selectedIds: string[];
  onApplyLabels?: (
    ids: string[],
    labels: { name: string; group: string }[],
    operation?: 'remove',
  ) => void | boolean;
  lastRecorded?: React.RefObject<RecordedCodeInstance | null>;
  customLayout: CodeWindowLayout | null;
  linkLayout?: CodeWindowLayout | null;
  canvasScope?: string;
  onCodeOpened?: (name:string, session:ActiveRecordingSession)=>void;
  effectiveLinks: EffectiveLink[];
  isSameActionName: (a: string, b: string) => boolean;
  resolveRecordingKey: (name: string) => string | undefined;
  getCurrentTime: () => number | null;
  getCodingDuration?: () => number | null;
  setActiveRecordings: React.Dispatch<
    React.SetStateAction<Record<string, ActiveRecordingSession>>
  >;
  updateLabelSelections: (
    updater:
      | LabelSelectionsMap
      | ((prev: LabelSelectionsMap) => LabelSelectionsMap),
  ) => void;
  setPrimaryAction: React.Dispatch<React.SetStateAction<string | null>>;
  setWarning: (message: string | null) => void;
  completeRecording: CompleteRecording;
  unavailable?: ReadonlySet<string>;
  recentActionsRef: React.MutableRefObject<string[]>;
  activeRecordingsRef: React.MutableRefObject<
    Record<string, ActiveRecordingSession>
  >;
  setActiveLabelButtons: React.Dispatch<
    React.SetStateAction<Record<string, boolean>>
  >;
};

export const useCodePanelInteractions = ({
  pushClock,
  recordingRoutes,
  activeMode,
  activeActions,
  teamNames,
  teamContext,
  selectedIds,
  onApplyLabels,
  lastRecorded,
  customLayout,
  linkLayout = customLayout,
  canvasScope,
  onCodeOpened,
  effectiveLinks,
  isSameActionName,
  resolveRecordingKey,
  getCurrentTime,
  getCodingDuration,
  setActiveRecordings,
  updateLabelSelections,
  setPrimaryAction,
  setWarning,
  completeRecording,
  unavailable,
  recentActionsRef,
  activeRecordingsRef,
  setActiveLabelButtons,
}: UseCodePanelInteractionsParams) => {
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

  const handleApplyLabel = useCallback(
    (groupName: string, option: string, operation?: 'remove') => {
      if (!onApplyLabels || selectedIds.length === 0) {
        setWarning('タイムラインのアクションを選択してください');
        return;
      }
      onApplyLabels(
        selectedIds,
        [{ group: groupName, name: option }],
        operation,
      );
      setWarning(null);
    },
    [onApplyLabels, selectedIds, setWarning],
  );

  const isImportedButton = useCallback(
    (id: string) => Boolean(customLayout?.buttons.find((button) => button.id === id)?.nativeOrigin),
    [customLayout],
  );
  const local = authoredProgram(linkLayout);
  const acceptsProgram = useCallback((id: string) => local
    ? customLayout?.buttons.some(b => b.id === id && b.type === 'action' && !b.nativeOrigin) === true
    : isImportedButton(id), [local, customLayout, isImportedButton]);
  const getRecordingPolicy = useCallback((id: string) =>{
    const button=customLayout?.buttons.find(b=>b.id===id);
    const policy=localGuards(button);
    return policy?{blockDeactivateAll:policy.protect,labelGate:policy.labels==='allow'?undefined:policy.labels}
      :recordingPolicy(button?.nativeOrigin);
  }, [customLayout]);
  const getNotePrompt = useCallback((id:string) => {
    const buttons = customLayout?.buttons.filter(b=>b.id===id);
    return buttons?.length === 1 && buttons[0].type==='action' && !buttons[0].nativeOrigin
      ? buttons[0].notePrompt : undefined;
  },[customLayout]);
  const { handleActionClick } = useActionButtonInteractions({
    onCodeOpened, getNotePrompt, getRecordingPolicy,
    getCodingDuration,
    isImportedButton, acceptsProgram,
    activeRecordingsRef,
    activeMode,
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
    getButtonColorByName,
  });

  const getActionButtonById = useCallback(
    (id: string) => {
      // Different buttons may legitimately share the same display name.
      // Resolve only the stable ID. An occupied row is protected separately
      // by the recording owner check in handleActionClick.
      const matches = customLayout?.buttons.filter((entry) => entry.id === id);
      if (matches?.length !== 1 || matches[0].type !== 'action') return undefined;
      const button = matches[0];
      const name = runtimeButtonName(button, teamContext);
      if (!name.trim() || (!button.nativeOrigin && containsUnresolvedTeamPlaceholder(name))) return undefined;
      if (shadowsImportedRow(button, name, linkLayout ?? customLayout)) return undefined;
      return { button, name };
    },
    [customLayout, teamContext, linkLayout],
  );

  const getActiveRecordingKeyById = useCallback(
    (id: string): string | undefined =>
      canvasScope === undefined
        ? undefined
        : findSourceRecordingKey(activeRecordingsRef.current, {
            scope: canvasScope,
            buttonId: id,
          }),
    [activeRecordingsRef, canvasScope],
  );

  // One already-resolved edge, never raw archive values, a script or a
  // click on a guessed Action type. The caller owns source activation.
  const handleRecordingLink = useCallback(
    (
      source: 'code' | 'action-toggle' | 'linked-label',
      fromId: string,
      toId: string,
      effect: 'activate' | 'deactivate',
    ): void => {
      if (
        activeMode !== 'code' || !canvasScope || !fromId || !toId ||
        fromId === toId || unavailable?.has(fromId) || unavailable?.has(toId) ||
        isImportedButton(fromId) || isImportedButton(toId)
      ) return;
      if (effect !== 'activate' && effect !== 'deactivate') return;
      if (source === 'code' && getActiveRecordingKeyById(fromId) === undefined)
        return;
      const time = getCurrentTime();
      if (time === null || !Number.isFinite(time)) return;
      const target = getActionButtonById(toId);
      if (!target) return;
      if (effect === 'deactivate') {
        const key = getActiveRecordingKeyById(toId);
        if (key !== undefined) completeRecording(key, undefined, time);
        return;
      }
      if (getActiveRecordingKeyById(toId) !== undefined) return;
      const { button, name } = target;
      const teamName = classifyActionName(name, teamNames).team ?? '';
      handleActionClick(
        teamName,
        { action: name, types: [], results: [] },
        name,
        button.color,
        button.id,
        button.leadTimeSeconds,
        button.lagTimeSeconds,
        button.recordingMode,
        button.extendOnRepeat,
        { time, isolated: source !== 'linked-label' },
      );
    },
    [
      activeMode, canvasScope, unavailable, isImportedButton, getCurrentTime,
      getActiveRecordingKeyById, completeRecording, getActionButtonById,
      teamNames, handleActionClick,
    ],
  );

  // Only for a Toggle already classified by the caller. A raw button kind
  // or a display name is never evidence of a Toggle. Do not infer ordering
  // for mixed, chained or ambiguous effects.
  const handleActionToggle = useCallback(
    (sourceId: string): void => {
      const edges = effectiveLinks.filter(
        (link) => link.fromId === sourceId || link.toId === sourceId,
      );
      if (edges.length !== 1) return;
      const edge = edges[0];
      if (
        edge.fromId !== sourceId || !edge.toId ||
        (edge.type !== 'activate' && edge.type !== 'deactivate')
      ) return;
      handleRecordingLink('action-toggle', sourceId, edge.toId, edge.type);
    },
    [effectiveLinks, handleRecordingLink],
  );

  const startLinkedAction = useCallback(
    (fromId: string, toId: string) =>
      handleRecordingLink('linked-label', fromId, toId, 'activate'),
    [handleRecordingLink],
  );

  const applyLastRecordedLabel = useCallback(
    (group: string, name: string) => {
      const previous = lastRecorded?.current;
      if (!previous || previous.scope !== canvasScope || !onApplyLabels)
        return false;
      return onApplyLabels([previous.id], [{ group, name }]) !== false;
    },
    [canvasScope, lastRecorded, onApplyLabels],
  );

  const { handleLabelButtonClick } = useLabelButtonInteractions({
    getCodingDuration,
    applyLastRecordedLabel,
    linkedActions: {
      getActiveRecordingKeyById, startLinkedAction,
      prepareNext(id, group, time) {
        const target = nextLabelCode(linkLayout, id, group, time, getActionButtonById,
          getActiveRecordingKeyById, name => !!activeRecordingsRef.current[name], unavailable);
        if (!target) return target;
        if (!canvasScope) return null;
        const { name, button } = target;
        const team = classifyActionName(name, teamNames).team ?? '';
        return () => handleActionClick(team, {action:name,types:[],results:[]}, name,
          button.color, button.id, button.leadTimeSeconds, button.lagTimeSeconds,
          undefined, undefined, {time:target.time,isolated:true});
      },
    },
    activeMode,
    hasSelectedTimelineItems: selectedIds.length > 0,
    teamNames,
    effectiveLinks,
    isSameActionName,
    resolveRecordingKey,
    getCurrentTime,
    setActiveRecordings,
    updateLabelSelections,
    setPrimaryAction,
    setWarning,
    completeRecording,
    activeRecordingsRef,
    setActiveLabelButtons,
    getButtonColorByName,
    handleApplyLabel,
  });

  const handleLabelSelect = useCallback(
    (actionName: string, groupName: string, option: string) => {
      if (activeMode === 'label') {
        handleApplyLabel(groupName, option);
        return;
      }

      const session = activeRecordingsRef.current[actionName];
      if (session && !acceptsRecordingLabel(session, getCurrentTime(), getCodingDuration?.() ?? undefined)) return;
      updateLabelSelections((prev) => {
        const current = prev[actionName] ?? {};
        return {
          ...prev,
          [actionName]: {
            ...current,
            [groupName]: option,
          },
        };
      });
      setPrimaryAction(actionName);
    },
    [activeMode, handleApplyLabel, setPrimaryAction, updateLabelSelections, activeRecordingsRef, getCurrentTime, getCodingDuration],
  );

  const getActionLabels = useCallback(
    (action: ActionDefinition) => resolveActionLabelGroups(action),
    [],
  );

  const { interrupt, press } = usePushSequence({
    clock: pushClock, local, scope: canvasScope, sessions: activeRecordingsRef,
    keyOf: getActiveRecordingKeyById, resolve: getActionButtonById,
    unavailable, currentTime: getCurrentTime, start: handleActionClick,
    complete: completeRecording, warn: setWarning,
  });

  // One classification and a single clock sample per operation. A label
  // restriction can neither start/stop a Code nor fall back to a last row.
  const applyRecordingRoute = useCallback(
    (button: CodeWindowButton, route: RecordingRoute) => {
      const id = button.id;
      if (activeMode !== 'code' || !canvasScope || unavailable?.has(id)) return;
      if (route.effect === 'sequence') return press(id, route);
      const extra = 'additionalTargetIds' in route ? route.additionalTargetIds ?? [] : [];
      if (route.effect === 'activate-label') {
        const labels: {group:string; name:string}[] = [];
        for (const targetId of [route.targetId, ...extra]) {
          const receiver = customLayout?.buttons.find(b => b.id === targetId);
          const target = linkedLabel(receiver, local);
          if (!receiver || !target || unavailable?.has(targetId)) return;
          if (local) {
            const group = runtimeButtonName(receiver, teamContext);
            if (!group.trim() || containsUnresolvedTeamPlaceholder(group) ||
                labels.some(item => item.group === group)) return;
            target.group = group;
          }
          labels.push(target);
        }
        const at = getCurrentTime();
        if (at === null || !Number.isFinite(at)) return;
        if (route.source === 'code') {
          const from = getActionButtonById(id);
          if (!from || !acceptsProgram(id)) return;
          // Use the ordinary press transition, including automatic expiry
          // and reactive repeat. Only a fresh start may deliver these labels.
          const source = from.button;
          const started = handleActionClick('', { action: from.name, types: [], results: [] },
            from.name, source.color, id, source.leadTimeSeconds, source.lagTimeSeconds,
            source.recordingMode, source.extendOnRepeat, { time: at, isolated: true, press: true });
          if (!started || getActiveRecordingKeyById(id) === undefined) return;
        } else {
          const source = linkedLabel(button);
          if (!source) return;
          labels.unshift(source);
        }
        const duration = getCodingDuration?.() ?? undefined;
        const keys = Object.entries(activeRecordingsRef.current)
          .filter(([, session]) => session.source?.scope === canvasScope &&
            (!('sourceOnly' in route) || session.source.buttonId === id) &&
            acceptsProgram(session.source.buttonId) && acceptsRecordingLabel(session, at, duration))
          .map(([key]) => key);
        if (!keys.length) {
          setWarning('このラベルの対象となる記録中のコードがありません');
          return;
        }
        for (const { group, name } of labels)
          selectRecordingLabel(keys, group || undefined, name, updateLabelSelections, setActiveRecordings);
        setWarning(null);
        return;
      }
      const ids = route.effect === 'handoff'
        ? [...route.stopIds, ...route.startIds]
        : route.source === 'code' && route.effect === 'exclusive'
          ? route.peers : [route.targetId, ...extra];
      const targets = ids.map(getActionButtonById);
      if (!targets.length || targets.some((target, index) =>
        !target || !acceptsProgram(ids[index]) || unavailable?.has(ids[index]))) return;
      const time = getCurrentTime();
      if (time === null || !Number.isFinite(time)) return;
      // Preflight the complete set before closing any row. The two sets
      // are disjoint and use one authoritative playhead or Capture sample.
      const stops = route.effect === 'handoff' ? route.stopIds : ids;
      const active = stops.map(getActiveRecordingKeyById).filter(key => key !== undefined);
      if (route.source === 'label') {
        if (button.type !== 'label' || button.nativeOrigin?.role !== 'label' ||
            !button.name || !button.labelValue) return;
        if (!active.length) {
          setWarning('このラベルのリンク先で記録中のコードがありません');
          return;
        }
        const key = active[0];
        if (!acceptsRecordingLabel(activeRecordingsRef.current[key], time, getCodingDuration?.() ?? undefined)) return;
        const value = button.labelValue;
        updateLabelSelections(prev => ({
          ...prev, [key]: { ...prev[key], [button.name]: value },
        }));
        setWarning(null);
        return;
      }
      const from = getActionButtonById(id);
      if (!from || !acceptsProgram(id)) return;
      const sourceKey = getActiveRecordingKeyById(id);
      if (sourceKey !== undefined) {
        if (route.source === 'code') completeRecording(sourceKey, undefined, time);
        return;
      }
      // Distinct template titles can resolve to the same team row.
      // Reject before the stop phase of a handoff, not half way through it.
      if (local && new Set([from.name, ...targets.map(target => target?.name)]).size !== targets.length + 1) {
        setWarning('連動するコードの名前が重複しています');
        return;
      }
      // Two opposite IF arms on the same receiver have no established
      // priority. Reject the whole start, but always let an owner stop.
      if ('opposingIds' in route && route.opposingIds?.some(other =>
        unavailable?.has(other) || !getActionButtonById(other) ||
        getActiveRecordingKeyById(other) !== undefined)) {
        setWarning('連動先の開始条件と終了条件が重なります。先に操作元の記録を終了してください。');
        return;
      }
      // Preflight all rows before starting even the trigger. An already
      // active receiver keeps its original interval, including its lead.
      const starts = route.effect === 'activate' || route.effect === 'handoff';
      const pending = starts ? targets.flatMap((target, index) =>
        target && (route.effect !== 'handoff' || route.startIds.includes(ids[index])) &&
        getActiveRecordingKeyById(ids[index]) === undefined ? [target] : []) : [];
      if ((route.source === 'code' && activeRecordingsRef.current[from.name]) ||
          pending.some(target => activeRecordingsRef.current[target.name])) {
        setWarning('この名前のコードはすでに記録中です');
        return;
      }
      const start = ({ name, button }: typeof from) => handleActionClick(
        '', { action: name, types: [], results: [] }, name, button.color,
        button.id, button.leadTimeSeconds, button.lagTimeSeconds,
        undefined, undefined, { time, isolated: true },
      );
      if (route.effect !== 'activate')
        for (const key of active) completeRecording(key, undefined, time);
      if (route.source === 'code') start(from);
      for (const target of pending) start(target);
    },
    [activeMode, canvasScope, unavailable, getActionButtonById, getCurrentTime, getCodingDuration, press,
      getActiveRecordingKeyById, completeRecording, activeRecordingsRef, setWarning,
      handleActionClick, updateLabelSelections, customLayout, teamContext, local, acceptsProgram, setActiveRecordings],
  );

  // Validate the stored graph before projection can remove an unavailable
  // endpoint. One press samples the selected playhead / capture clock once.
  const pressStartGroup = useCallback((id: string, plan: StartPlan | null) => {
    if (activeMode !== 'code' || !canvasScope) return;
    const time = getCurrentTime();
    if (time === null || !Number.isFinite(time)) return;
    const owner = getActiveRecordingKeyById(id);
    if (owner !== undefined) {
      completeRecording(owner, undefined, time);
      return;
    }
    const pending = [];
    const expired = new Map<string, number>();
    const rows = new Set<string>();
    const duration = getCodingDuration?.();
    if (!plan) {
      setWarning('開始リンクの組み合わせを確認してください');
      return;
    }
    const initial = initialStartLabels(linkLayout, customLayout, plan, teamContext, unavailable);
    if (!initial) {
      setWarning('起動ラベルと対象のグループを確定できません');
      return;
    }
    for (const key of [id, ...plan.targets]) {
      const target = getActionButtonById(key);
      if (!target || unavailable?.has(key) || rows.has(target.name)) {
        setWarning('開始リンクの対象を一意に特定できません');
        return;
      }
      rows.add(target.name);
      const activeKey = getActiveRecordingKeyById(key);
      if (activeKey !== undefined) {
        const due = getDueAutomaticRecordingEnd(
          activeRecordingsRef.current[activeKey], time, duration ?? undefined,
        );
        if (due === null) {
          // Never relabel another phase's running marker. Reject the
          // complete switch before closing any owner or writing a label.
          if (plan.labels.some(entry => entry.target === key)) {
            setWarning('前の補助コードが記録中です。終了後に切り替えてください');
            return;
          }
          continue;
        }
        expired.set(activeKey, due);
      }
      if ((activeRecordingsRef.current[target.name] && activeKey !== target.name) ||
          (target.button.recordingMode && duration != null && time >= duration)) {
        setWarning('開始リンクの対象を記録できません');
        return;
      }
      pending.push(target);
    }
    const stops = [];
    for (const stop of plan.stops) {
      const target = getActionButtonById(stop);
      if (!target || unavailable?.has(stop) || rows.has(target.name)) {
        setWarning('停止リンクの対象を一意に特定できません');
        return;
      }
      rows.add(target.name);
      const key = getActiveRecordingKeyById(stop);
      if (key !== undefined) stops.push(key);
    }
    // All targets are known before the first mutation. Resolve every
    // transition from one clock reading, even when Capture is advancing.
    for (const key of stops) completeRecording(key, undefined, time);
    for (const [key, end] of expired) completeRecording(key, undefined, end);
    for (const {name, button} of pending) {
      const team = classifyActionName(name, teamNames).team ?? '';
      handleActionClick(team, {action: name, types: [], results: []}, name,
        button.color, button.id, button.leadTimeSeconds, button.lagTimeSeconds,
        button.recordingMode, button.extendOnRepeat, {time, isolated: true});
      const values = initial.get(button.id);
      if (values && getActiveRecordingKeyById(button.id) === name && activeRecordingsRef.current[name]?.labelGate!=='blocked')
        updateLabelSelections(prev => ({...prev, [name]: {...prev[name], ...values}}));
    }
  }, [activeMode, canvasScope, getCurrentTime, getCodingDuration, getActiveRecordingKeyById,
    linkLayout, customLayout, teamContext, updateLabelSelections,
    completeRecording, getActionButtonById, unavailable, activeRecordingsRef, teamNames,
    handleActionClick, setWarning]);

  const handleCustomButtonClick = useCallback(
    (button: CodeWindowButton, operation?: 'remove', codeGuard?: string, activationRules?: ActivationRules) => {
      if (!operation) interrupt(button.id);
      const route = recordingRoutes?.get(button.id);
      if (route) {
        if (operation !== 'remove') applyRecordingRoute(button, route);
        return;
      }
      if (operation === 'remove') {
        if (
          activeMode === 'label' &&
          button.type === 'label' &&
          button.labelValue
        ) {
          handleApplyLabel(
            runtimeButtonName(button, teamContext),
            button.labelValue,
            operation,
          );
        }
        return;
      }
      if (button.type === 'action') {
        const plan = linkLayout ? independentStarts(linkLayout, button.id) : undefined;
        if (plan === null || plan?.targets.length) {
          pressStartGroup(button.id, plan);
          return;
        }
        const buttonName = runtimeButtonName(button, teamContext);
        if (!button.nativeOrigin && containsUnresolvedTeamPlaceholder(buttonName)) {
          setWarning(null);
          return;
        }
        if (shadowsImportedRow(button, buttonName, linkLayout ?? customLayout)) {
          setWarning('追加コードの展開後の名前が元の記録行と重なります。別の名前を設定してください。');
          return;
        }
        const { team, action: actionName } = classifyActionName(
          buttonName,
          teamNames,
        );
        const teamName = team ?? '';

        const action = activeActions.find(
          (entry) => entry.action === actionName,
        );
        const effectiveAction: ActionDefinition =
          action ||
          ({
            action: actionName,
            types: [],
            results: [],
            groups: [],
          } as ActionDefinition);

        const labels = transitionLabels(linkLayout, customLayout, button.id, teamContext, unavailable);
        if (labels === null) {
          setWarning('切替時のラベルを確定できません。リンクとグループを確認してください。');
          return;
        }
        handleActionClick(
          teamName,
          effectiveAction,
          buttonName,
          button.color,
          button.id,
          button.leadTimeSeconds,
          button.lagTimeSeconds,
          button.recordingMode,
          button.extendOnRepeat,
          undefined,
          codeGuard,
          activationRules,
          labels,
        );
        return;
      }

      if (button.type === 'label' && button.labelValue) {
        const labelButtonName = runtimeButtonName(button, teamContext);
        handleLabelButtonClick(button, labelButtonName, button.labelValue);
      }
    },
    [
      recordingRoutes, interrupt, linkLayout, setWarning, pressStartGroup, customLayout, unavailable,
      applyRecordingRoute,
      activeActions,
      activeMode,
      handleApplyLabel,
      handleActionClick,
      handleLabelButtonClick,
      teamContext,
      teamNames,
    ],
  );

  return {
    handleActionToggle,
    handleRecordingLink,
    handleActionClick,
    handleLabelSelect,
    handleCustomButtonClick,
    getActionLabels,
  };
};
