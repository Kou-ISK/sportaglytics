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
}

interface UseLabelButtonInteractionsParams {
  activeMode: 'code' | 'label';
  linkedActions?: LinkedActions;
  hasSelectedTimelineItems: boolean;
  teamNames: string[];
  effectiveLinks: EffectiveLink[];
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
  completeRecording: (
    actionName: string,
    labelsPatch?: Record<string, string>,
  ) => void;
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

      if (button.labelTargetMode === 'linked' && linkedActions) {
        const { labelNames, stopNames, startIds } = planLinkedLabelOperation(
          effectiveLinks,
          button.id,
          linkedActions.getActiveRecordingKeyById,
        );
        if (labelNames.length === 0) {
          setWarning('このラベルのリンク先で記録中のコードがありません');
          return;
        }
        updateLabelSelections((prev) => {
          const next = { ...prev };
          for (const name of labelNames)
            next[name] = { ...next[name], [labelButtonName]: labelValue };
          return next;
        });
        for (const name of stopNames)
          completeRecording(name, { [labelButtonName]: labelValue });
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
        setActiveRecordings((prev) => ({
          ...prev,
          [targetActionName]: {
            teamName:
              classifyActionName(targetActionName, teamNames).team ?? '',
            startTime: time,
            leadTimeSeconds: 0,
            lagTimeSeconds: 0,
            color: getButtonColorByName(targetActionName) ?? button.color,
            activateTargets: [],
            activateTargetColors: targetColors,
          },
        }));
        updateLabelSelections((prev) => ({
          ...prev,
          [targetActionName]: prev[targetActionName] ?? {},
        }));
        setPrimaryAction(targetActionName);
        break;
      }

      const targetActions = new Set<string>([
        ...alreadyRecording,
        ...toDeactivate,
      ]);
      if (
        button.nativeOrigin?.role === 'label' &&
        button.nativeOrigin.secondaryName === '' &&
        button.name === ''
      ) {
        // A separate collection avoids collisions with arbitrary user group
        // names. Like grouped selections, it belongs only to this recording.
        setActiveRecordings((prev) => {
          const next = { ...prev };
          for (const key of alreadyRecording) {
            const session = prev[key];
            if (!session || session.ungroupedLabels?.includes(labelValue)) continue;
            next[key] = {
              ...session,
              ungroupedLabels: [...(session.ungroupedLabels ?? []), labelValue],
            };
          }
          return next;
        });
        setWarning(null);
        return;
      }
      if (targetActions.size > 0) {
        updateLabelSelections((prev) => {
          const next = { ...prev };
          targetActions.forEach((actionName) => {
            const current = next[actionName] ?? {};
            next[actionName] = {
              ...current,
              [labelButtonName]: labelValue,
            };
          });
          return next;
        });
      }

      toDeactivate.forEach((actionName) =>
        completeRecording(actionName, { [labelButtonName]: labelValue }),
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
