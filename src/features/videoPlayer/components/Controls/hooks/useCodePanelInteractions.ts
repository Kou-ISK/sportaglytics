import { useCallback } from 'react';
import type {
  ActionDefinition,
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import {
  containsUnresolvedTeamPlaceholder,
  replaceTeamPlaceholderAliases,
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
  canvasScope?: string;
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
          replaceTeamPlaceholderAliases(entry.name, teamContext) === buttonName,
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
  const { handleActionClick } = useActionButtonInteractions({
    isImportedButton,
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
      const button = customLayout?.buttons.find(
        (entry) => entry.id === id && entry.type === 'action',
      );
      if (!button || !customLayout) return undefined;
      const name = replaceTeamPlaceholderAliases(button.name, teamContext);
      if (containsUnresolvedTeamPlaceholder(name)) return undefined;
      // The current timeline runtime keys recordings by name. Do not guess if
      // two buttons in the layout resolve to the same row.
      const matches = customLayout.buttons.filter(
        (entry) =>
          entry.type === 'action' &&
          replaceTeamPlaceholderAliases(entry.name, teamContext) === name,
      );
      return matches.length === 1 ? { button, name } : undefined;
    },
    [customLayout, teamContext],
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
      if (source === 'code' && getActiveRecordingKeyById(fromId) === undefined)
        return;
      const time = getCurrentTime();
      if (time === null || !Number.isFinite(time)) return;
      if (effect === 'deactivate') {
        const key = getActiveRecordingKeyById(toId);
        if (key !== undefined) completeRecording(key, undefined, time);
        return;
      }
      const target = getActionButtonById(toId);
      if (!target || getActiveRecordingKeyById(toId) !== undefined) return;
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
    applyLastRecordedLabel,
    linkedActions: { getActiveRecordingKeyById, startLinkedAction },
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
    [activeMode, handleApplyLabel, setPrimaryAction, updateLabelSelections],
  );

  const getActionLabels = useCallback(
    (action: ActionDefinition) => resolveActionLabelGroups(action),
    [],
  );

  const handleCustomButtonClick = useCallback(
    (button: CodeWindowButton, operation?: 'remove') => {
      if (operation === 'remove') {
        if (
          activeMode === 'label' &&
          button.type === 'label' &&
          button.labelValue
        ) {
          handleApplyLabel(
            replaceTeamPlaceholderAliases(button.name, teamContext),
            button.labelValue,
            operation,
          );
        }
        return;
      }
      if (button.type === 'action') {
        const buttonName = replaceTeamPlaceholderAliases(
          button.name,
          teamContext,
        );
        if (containsUnresolvedTeamPlaceholder(buttonName)) {
          setWarning(null);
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
        );
        return;
      }

      if (button.type === 'label' && button.labelValue) {
        const labelButtonName = replaceTeamPlaceholderAliases(
          button.name,
          teamContext,
        );
        handleLabelButtonClick(button, labelButtonName, button.labelValue);
      }
    },
    [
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
    handleRecordingLink,
    handleActionClick,
    handleLabelSelect,
    handleCustomButtonClick,
    getActionLabels,
  };
};
