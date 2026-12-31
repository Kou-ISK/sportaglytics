import type { CompleteRecording } from './useRecordingCompletion';
import { startSession } from '../domain/recordingGuards';
import { acceptsRecordingLabel } from '../domain/automaticRecording';
import { selectRecordingLabel } from '../domain/selectRecordingLabel';
import { classifyActionName } from '../../../../../utils/labelExtractors';
import { useCallback } from 'react';
import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';
import type { EffectiveLink } from '../effectiveLinks';
import { findRelatedLinks, resolveLinkEffects } from './codePanelLinkRules';
import type { ActiveRecordingSession } from './useActiveRecordings';
import type { LabelSelectionsMap } from './useLabelSelections';
import { planLinkedLabelOperation } from '../domain/linkedLabelOperation';

interface LinkedActions {
  getActiveRecordingKeyById: (id: string) => string | undefined;
  startLinkedAction: (fromId: string, toId: string) => void;
  prepareNext?: (id: string, group: string, time: number | null) => (() => void) | null | undefined;
}

interface UseLabelButtonInteractionsParams {
  activeMode: 'code' | 'label';
  linkedActions?: LinkedActions;
  hasSelectedTimelineItems: boolean;
  teamNames: string[];
  effectiveLinks: EffectiveLink[];
  isSameActionName: (a: string, b: string) => boolean;
  resolveRecordingKey: (name: string) => string | undefined;
  getCodingDuration?: () => number | null;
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
  activeRecordingsRef: React.MutableRefObject<
    Record<string, ActiveRecordingSession>
  >;
  setActiveLabelButtons: React.Dispatch<
    React.SetStateAction<Record<string, boolean>>
  >;
  getButtonColorByName: (buttonName: string) => string | undefined;
  applyLastRecordedLabel?: (group: string, name: string) => boolean;
  handleApplyLabel: (groupName: string, option: string) => void;
}

export const useLabelButtonInteractions = ({
  activeMode,
  linkedActions,
  hasSelectedTimelineItems,
  teamNames,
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
  activeRecordingsRef,
  setActiveLabelButtons,
  getButtonColorByName,
  handleApplyLabel,
  applyLastRecordedLabel,
}: UseLabelButtonInteractionsParams) => {
  const handleLabelButtonClick = useCallback(
    (button: CodeWindowButton, labelButtonName: string, labelValue: string) => {
      setActiveLabelButtons((prev) => ({ ...prev, [button.id]: true }));
      setTimeout(() => {
        setActiveLabelButtons((prev) => ({ ...prev, [button.id]: false }));
      }, 1000);

      if (activeMode === 'label') {
        if (hasSelectedTimelineItems)
          handleApplyLabel(labelButtonName, labelValue);
        else setWarning('タイムラインのアクションを選択してください');
        return;
      }

      const at = getCurrentTime();
      const duration = getCodingDuration?.() ?? undefined;
      const eligible = (key: string) =>
        acceptsRecordingLabel(activeRecordingsRef.current[key], at, duration);
      const patch = (key: string) =>
        eligible(key) ? { [labelButtonName]: labelValue } : undefined;
      if (button.labelTargetMode === 'linked' && linkedActions) {
        const { labelNames, stopNames, startIds } = planLinkedLabelOperation(
          effectiveLinks,
          button.id,
          linkedActions.getActiveRecordingKeyById,
        );
        // "Apply and stop" is one operation per eligible target. A
        // different, writable row cannot authorize closing a blocked row.
        const recipients = new Set(labelNames.filter(eligible));
        if (!recipients.size) {
          setWarning('このラベルのリンク先で記録中のコードがありません');
          return;
        }
        if (stopNames.some((name) => recipients.has(name)) &&
            (at === null || !Number.isFinite(at))) {
          setWarning('終了時刻を確認できません');
          return;
        }
        const startNext = linkedActions.prepareNext?.(button.id, labelButtonName, at);
        if (startNext === null || (startNext && startIds.length)) {
          setWarning('付与後に起動するコードを確定できません');
          return;
        }
        selectRecordingLabel(recipients, labelButtonName, labelValue, updateLabelSelections, setActiveRecordings);
        for (const name of stopNames)
          if (recipients.has(name))
            completeRecording(name, { [labelButtonName]: labelValue }, at ?? undefined);
        startNext?.();
        for (const id of startIds) linkedActions.startLinkedAction(button.id, id);
        setWarning(null);
        return;
      }

      const relatedLinks = findRelatedLinks(
        button.nativeOrigin ? [] : effectiveLinks,
        labelButtonName,
        isSameActionName,
        button.id,
      );
      const effects = resolveLinkEffects(
        relatedLinks,
        labelButtonName,
        isSameActionName,
        button.id,
      );

      const toDeactivate: string[] = [];
      for (const { name: targetName, buttonId } of effects.deactivateTargets) {
        const targetKey = buttonId
          ? linkedActions?.getActiveRecordingKeyById(buttonId)
          : resolveRecordingKey(targetName);
        if (!targetKey) continue;
        toDeactivate.push(targetKey);
        break;
      }

      const alreadyRecording = Object.keys(activeRecordingsRef.current);
      if (
        !alreadyRecording.length &&
        !relatedLinks.length &&
        button.nativeOrigin?.role === 'label'
      ) {
        const applied = applyLastRecordedLabel?.(labelButtonName, labelValue);
        setWarning(
          applied
            ? null
            : 'このコードウィンドウでコードを記録するか、ラベルモードで場面を選択してください。',
        );
        return;
      }

      for (const { name: targetActionName, buttonId } of effects.activateTargets) {
        if (buttonId) {
          linkedActions?.startLinkedAction(button.id, buttonId);
          break;
        }
        if (activeRecordingsRef.current[targetActionName]) break;
        const time = getCurrentTime();
        if (time === null) break;
        const targetColors: Record<string, string | undefined> = {};
        setActiveRecordings((prev) => startSession(prev, targetActionName, {
            teamName:
              classifyActionName(targetActionName, teamNames).team ?? '',
            startTime: time,
            leadTimeSeconds: 0,
            lagTimeSeconds: 0,
            color: getButtonColorByName(targetActionName) ?? button.color,
            activateTargets: [],
            activateTargetColors: targetColors,
        }));
        updateLabelSelections((prev) => ({
          ...prev,
          [targetActionName]: prev[targetActionName] ?? {},
        }));
        setPrimaryAction(targetActionName);
        break;
      }

      const targetActions = new Set([...alreadyRecording, ...toDeactivate].filter(eligible));
      if (
        button.nativeOrigin?.role === 'label' &&
        button.nativeOrigin.secondaryName === '' &&
        button.name === ''
      ) {
        selectRecordingLabel(alreadyRecording.filter(eligible), undefined, labelValue, updateLabelSelections, setActiveRecordings);
        setWarning(null);
        return;
      }
      if (targetActions.size > 0) {
        selectRecordingLabel(targetActions, labelButtonName, labelValue, updateLabelSelections, setActiveRecordings);
      }

      toDeactivate.forEach((actionName) =>
        completeRecording(actionName, patch(actionName)),
      );

      setWarning(null);
    },
    [
      activeMode,
      activeRecordingsRef,
      completeRecording,
      effectiveLinks,
      getButtonColorByName,
      getCurrentTime,
      getCodingDuration,
      handleApplyLabel,
      applyLastRecordedLabel,
      hasSelectedTimelineItems,
      isSameActionName,
      linkedActions,
      resolveRecordingKey,
      setActiveLabelButtons,
      setActiveRecordings,
      setPrimaryAction,
      setWarning,
      teamNames,
      updateLabelSelections,
    ],
  );

  return {
    handleLabelButtonClick,
  };
};
