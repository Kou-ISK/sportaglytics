import { startSession, type RecordingPolicy } from '../domain/recordingGuards';
import { applyActivationLabels } from '../domain/activationLabels';
import type { ActivationRules } from '../../../../../shared/codeWindowScript/activationLabel';
import { useCallback } from 'react';
import type { ActionDefinition } from '../../../../../types/settings/coreTypes';
import {
  findSourceRecordingKey,
  type ActiveRecordingSession,
} from './useActiveRecordings';
import type { TransitionLabels } from '../domain/transitionLabels';
import { acceptsRecordingLabel, repeatAutomaticRecording } from '../domain/automaticRecording';
import type { CompleteRecording } from './useRecordingCompletion';
import type { LabelSelectionsMap } from './useLabelSelections';
import { findRelatedLinks, resolveLinkEffects } from './codePanelLinkRules';
import type { EffectiveLink } from '../effectiveLinks';

// A press may drive downstream labels. A directed DOWN targeting a
// running code must never extend or toggle it.
type ActivationSample = { time: number; isolated: boolean; press?: true };

interface UseActionButtonInteractionsParams {
  onCodeOpened?: (name:string, session:ActiveRecordingSession)=>void;
  getRecordingPolicy?: (id: string) => RecordingPolicy;
  getNotePrompt?: (id:string)=>ActiveRecordingSession['notePrompt'];
  activeMode: 'code' | 'label';
  canvasScope?: string;
  activeRecordingsRef: React.RefObject<Record<string, ActiveRecordingSession>>;
  effectiveLinks: EffectiveLink[];
  acceptsProgram?: (id: string) => boolean;
  isImportedButton?: (id: string) => boolean;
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
  recentActionsRef: React.MutableRefObject<string[]>;
  getButtonColorByName: (buttonName: string) => string | undefined;
}

const normalizePaddingSeconds = (value: number | undefined): number => {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, value)
    : 0;
};

export const useActionButtonInteractions = ({
  activeMode,
  onCodeOpened, getRecordingPolicy, getNotePrompt,
  canvasScope,
  activeRecordingsRef,
  effectiveLinks,
  isImportedButton,
  acceptsProgram = isImportedButton,
  isSameActionName,
  resolveRecordingKey,
  getCurrentTime,
  getCodingDuration,
  setActiveRecordings,
  updateLabelSelections,
  setPrimaryAction,
  setWarning,
  completeRecording,
  recentActionsRef,
  getButtonColorByName,
}: UseActionButtonInteractionsParams): {
  handleActionClick: (
    teamName: string,
    action: ActionDefinition,
    originalButtonName?: string,
    buttonColor?: string,
    buttonId?: string,
    leadTimeSeconds?: number,
    lagTimeSeconds?: number,
    recordingMode?: 'single-click',
    extendOnRepeat?: boolean,
    sample?: ActivationSample,
    codeGuard?: string,
    activationRules?: ActivationRules,
    labels?: TransitionLabels,
  ) => true | undefined;
} => {
  const handleActionClick = useCallback(
    (
      teamName: string,
      action: ActionDefinition,
      originalButtonName?: string,
      buttonColor?: string,
      buttonId?: string,
      leadTimeSeconds?: number,
      lagTimeSeconds?: number,
      recordingMode?: 'single-click',
      extendOnRepeat?: boolean,
      sample?: ActivationSample,
      codeGuard?: string,
      activationRules?: ActivationRules,
      labels?: TransitionLabels,
    ) => {
      if (activeMode === 'label') {
        return;
      }

      if (activationRules && (!canvasScope || !buttonId || !acceptsProgram?.(buttonId) ||
          sample || codeGuard)) return;
      const clickedButtonName = originalButtonName || action.action;

      // Link effects belong to the source button's activation edge only.
      const time = sample?.time ?? getCurrentTime();
      if (time === null || !Number.isFinite(time)) return;
      const duration = labels || activationRules || sample?.press ? getCodingDuration?.() ?? undefined : undefined;
      if (recordingMode && duration !== undefined && time >= duration) return;
      // A directed activation is not a user press and never stops or
      // extends a recording that is already active.
      const source =
        canvasScope && buttonId
          ? { scope: canvasScope, buttonId, ...(codeGuard ? { codeGuard } : {}) }
          : undefined;
      const activeKey = source
        ? findSourceRecordingKey(activeRecordingsRef.current, source)
        : resolveRecordingKey(clickedButtonName);
      if (sample && !sample.press && activeKey) return;
      if (activeKey) {
        const active = activeRecordingsRef.current[activeKey];
        if (!active?.automatic) {
          if (sample?.press) completeRecording(activeKey, undefined, time);
          else completeRecording(activeKey);
          return;
        }
        const next = repeatAutomaticRecording(active, time);
        if (next) {
          if (next !== active)
            setActiveRecordings((prev) => ({ ...prev, [activeKey]: next }));
          return;
        }
        completeRecording(activeKey, undefined, active.automatic.deadline);
      }

      // The row map is still keyed by its activation-time name. Never replace
      // another in-flight session that happens to own that exact name.
      if (activeRecordingsRef.current[clickedButtonName]) {
        if (!sample || sample.press)
          setWarning('この名前のコードはすでに記録中です');
        return;
      }

      // A local settings link matched by display name cannot supply missing
      // archive behavior. Isolated edges also never infer a chain order.
      const isolated = sample?.isolated || !!activationRules ||
        (buttonId && isImportedButton?.(buttonId));
      const relatedLinks = findRelatedLinks(
        // Explicit handoffs never accept a name-only global rule. Such a
        // rule could consume a recipient before its scoped ID is checked.
        isolated ? [] : labels ? effectiveLinks.filter(l => l.fromId && l.toId) : effectiveLinks,
        clickedButtonName,
        isSameActionName,
        buttonId,
      );
      const effects = resolveLinkEffects(
        relatedLinks,
        clickedButtonName,
        isSameActionName,
        buttonId,
      );

      if (labels && (!source || isolated)) return;
      const stopped = new Set<string>();
      const recipients: string[] = [];
      for (const { name, buttonId: linkedId } of [
        ...effects.exclusiveTargets,
        ...effects.deactivateTargets,
      ]) {
        // A renamed button still owns the recording it started. Never close
        // another document's recording just because its row name matches.
        const targetKey =
          linkedId && canvasScope
            ? findSourceRecordingKey(activeRecordingsRef.current, {
                scope: canvasScope,
                buttonId: linkedId,
              })
            : resolveRecordingKey(name);
        if (!targetKey || stopped.has(targetKey)) continue;
        if (!labels) {
          stopped.add(targetKey);
          completeRecording(targetKey, undefined, time);
          continue;
        }
        if (linkedId) {
          const prior = activeRecordingsRef.current[targetKey];
          if (prior && prior.startTime <= time && acceptsRecordingLabel(prior, time, duration))
            recipients.push(targetKey);
        }
        stopped.add(targetKey);
      }
      if (labels && Object.keys(labels.before).length && recipients.length > 1) {
        setWarning('切替前のラベル対象が複数あります。先に記録を終了してください。');
        return;
      }
      if (labels) for (const key of stopped) {
        completeRecording(key, key === recipients[0] ? labels.before : undefined, time);
      }

      setPrimaryAction(clickedButtonName);

      const targetColors: Record<string, string | undefined> = {};
      // Existing Code → Code copies are persisted per row, not per button.
      const activateTargets = [...new Set(effects.activateTargets.map(({ name }) => name))];
      activateTargets.forEach((targetName) => {
        targetColors[targetName] = getButtonColorByName(targetName);
      });

      const lag = normalizePaddingSeconds(lagTimeSeconds);
      const note = source ? {id:crypto.randomUUID(),text:''} : undefined;
      const policy = buttonId ? getRecordingPolicy?.(buttonId) : undefined;
      const notePrompt = buttonId ? getNotePrompt?.(buttonId) : undefined;
      setActiveRecordings((prev) => {
        const opened: ActiveRecordingSession = {
          ...policy,
          source,
          ...(note ? { liveNote: note } : {}),
          ...(notePrompt ? { notePrompt } : {}),
          teamName,
          startTime: time,
          leadTimeSeconds: normalizePaddingSeconds(leadTimeSeconds),
          lagTimeSeconds: lag,
          automatic:
            recordingMode === 'single-click'
              ? {
                  deadline: time + lag,
                  duration: lag,
                  extendOnRepeat: extendOnRepeat === true,
                }
              : undefined,
          color: buttonColor,
          activateTargets,
          activateTargetColors: targetColors,
        };
        const next = startSession(prev, clickedButtonName, opened);
        // Only a successful off -> on transition can write. No render,
        // focus, restore or stop event replays the script.
        return activationRules && source && acceptsProgram
          ? applyActivationLabels(next, source.scope, time, activationRules, acceptsProgram, duration)
          : next;
      });
      if (note && notePrompt === 'activation') {
        const opened = Object.values(activeRecordingsRef.current).find(s => s.liveNote?.id === note.id);
        if (opened) onCodeOpened?.(clickedButtonName, opened);
      }
      updateLabelSelections((prev) => ({
        ...prev,
        [clickedButtonName]: policy?.labelGate === 'blocked' ? {} :
            { ...prev[clickedButtonName], ...labels?.after },
      }));

      setWarning(null);
      recentActionsRef.current = [
        ...recentActionsRef.current.slice(-10),
        action.action,
      ];
      return true as const;
    },
    [
      activeMode,
      onCodeOpened, getRecordingPolicy, getNotePrompt,
      canvasScope,
      activeRecordingsRef,
      completeRecording,
      effectiveLinks,
      getButtonColorByName,
      getCurrentTime,
      getCodingDuration,
      isSameActionName,
      isImportedButton, acceptsProgram,
      recentActionsRef,
      resolveRecordingKey,
      setActiveRecordings,
      setPrimaryAction,
      setWarning,
      updateLabelSelections,
    ],
  );

  return {
    handleActionClick,
  };
};
