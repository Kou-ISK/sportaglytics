import type { ActivationLabel } from '../../../../../shared/codeWindowScript/activationLabel';
import { useCallback } from 'react';
import type { ActionDefinition } from '../../../../../types/settings/coreTypes';
import {
  findSourceRecordingKey,
  type ActiveRecordingSession,
} from './useActiveRecordings';
import { repeatAutomaticRecording } from '../domain/automaticRecording';
import type { CompleteRecording } from './useRecordingCompletion';
import type { LabelSelectionsMap } from './useLabelSelections';
import { findRelatedLinks, resolveLinkEffects } from './codePanelLinkRules';
import type { EffectiveLink } from '../effectiveLinks';

interface UseActionButtonInteractionsParams {
  activeMode: 'code' | 'label';
  canvasScope?: string;
  activeRecordingsRef: React.RefObject<Record<string, ActiveRecordingSession>>;
  effectiveLinks: EffectiveLink[];
  isImportedButton?: (id: string) => boolean;
  isSameActionName: (a: string, b: string) => boolean;
  resolveRecordingKey: (name: string) => string | undefined;
  getCurrentTime: () => number | null;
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
  canvasScope,
  activeRecordingsRef,
  effectiveLinks,
  isImportedButton,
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
    explicitActivation?: { time: number; isolated: boolean },
    codeGuard?: string,
    activationLabel?: ActivationLabel,
  ) => void;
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
      explicitActivation?: { time: number; isolated: boolean },
      codeGuard?: string,
      activationLabel?: ActivationLabel,
    ) => {
      if (activeMode === 'label') {
        return;
      }

      if (activationLabel && (!canvasScope || !buttonId || !isImportedButton?.(buttonId) ||
          explicitActivation || recordingMode || codeGuard)) return;
      const clickedButtonName = originalButtonName || action.action;

      // Link effects belong to the source button's activation edge only.
      const time = explicitActivation?.time ?? getCurrentTime();
      if (time === null) return;
      // A directed activation is not a user press and never stops or
      // extends a recording that is already active.
      const source =
        canvasScope && buttonId
          ? { scope: canvasScope, buttonId, ...(codeGuard ? { codeGuard } : {}) }
          : undefined;
      const activeKey = source
        ? findSourceRecordingKey(activeRecordingsRef.current, source)
        : resolveRecordingKey(clickedButtonName);
      if (explicitActivation && activeKey) return;
      if (activeKey) {
        const active = activeRecordingsRef.current[activeKey];
        if (!active?.automatic) {
          completeRecording(activeKey);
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
        if (!explicitActivation)
          setWarning('この名前のコードはすでに記録中です');
        return;
      }

      // A local settings link matched by display name cannot supply missing
      // archive behavior. Isolated edges also never infer a chain order.
      const isolated = explicitActivation?.isolated ||
        (buttonId && isImportedButton?.(buttonId));
      const relatedLinks = findRelatedLinks(
        isolated ? [] : effectiveLinks,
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

      const stopped = new Set<string>();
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
        stopped.add(targetKey);
        completeRecording(targetKey, undefined, time);
      }

      setPrimaryAction(clickedButtonName);

      const targetColors: Record<string, string | undefined> = {};
      // Existing Code → Code copies are persisted per row, not per button.
      const activateTargets = [...new Set(effects.activateTargets.map(({ name }) => name))];
      activateTargets.forEach((targetName) => {
        targetColors[targetName] = getButtonColorByName(targetName);
      });

      const lag = normalizePaddingSeconds(lagTimeSeconds);
      setActiveRecordings((prev) => {
        const opened: ActiveRecordingSession = {
          source,
          ...(source ? { liveNote: { id: crypto.randomUUID(), text: '' } } : {}),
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
        const next = { ...prev, [clickedButtonName]: opened };
        // Only a successful off -> on transition can write. No render,
        // focus, restore or stop event replays the script.
        if (activationLabel && source) {
          for (const [key, session] of Object.entries(next)) {
            const owner = session.source;
            if (!owner || owner.scope !== source.scope || !isImportedButton?.(owner.buttonId) ||
                (session.automatic && session.automatic.deadline <= time) ||
                session.trackedLabels?.some(tag => tag.trackingId === activationLabel.trackingId)) continue;
            next[key] = { ...session, trackedLabels: [...(session.trackedLabels ?? []), activationLabel] };
          }
        }
        return next;
      });
      updateLabelSelections((prev) => ({
        ...prev,
        [clickedButtonName]: prev[clickedButtonName] ?? {},
      }));

      setWarning(null);
      recentActionsRef.current = [
        ...recentActionsRef.current.slice(-10),
        action.action,
      ];
    },
    [
      activeMode,
      canvasScope,
      activeRecordingsRef,
      completeRecording,
      effectiveLinks,
      getButtonColorByName,
      getCurrentTime,
      isSameActionName,
      isImportedButton,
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
