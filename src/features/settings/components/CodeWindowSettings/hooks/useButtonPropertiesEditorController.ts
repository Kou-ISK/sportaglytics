import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';
import type { ButtonPropertiesEditorProps } from '../ButtonPropertiesEditor.types';
import type { ButtonPropertiesEditorViewProps } from '../ButtonPropertiesEditor.types';

export const useButtonPropertiesEditorController = ({
  button,
  onUpdate,
  onDelete,
  availableActions,
  availableLabelGroups,
  scriptPreview,
  shortcutIssue,
  linked,
  canvasWidth = 800,
  canvasHeight = 600,
}: ButtonPropertiesEditorProps): ButtonPropertiesEditorViewProps => {
  const fill = button?.workingAppearance?.fill ?? button?.color;
  const [localColor, setLocalColor] = useState(fill || '');
  const [tabIndex, setTabIndex] = useState(0);
  const nameInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setLocalColor(fill || '');
  }, [button?.id, fill]);

  const currentLabelGroup = useMemo(
    () =>
      availableLabelGroups.find((group) => group.groupName === button?.name),
    [availableLabelGroups, button?.name],
  );

  const handleChange = useCallback(
    (field: keyof CodeWindowButton, value: unknown): void => {
      if (!button) {
        return;
      }

      if (
        button.type === 'native' &&
        (field === 'textAlign' || field === 'borderRadius')
      ) {
        onUpdate({
          ...button,
          workingAppearance: { ...button.workingAppearance, [field]: value },
        });
        return;
      }
      if (field === 'hotkey') {
        onUpdate({
          ...button,
          hotkey: typeof value === 'string' ? value : undefined,
          copiedRecordingKey: undefined,
          copiedShortcutEvent: undefined,
          ...(!value ? { showHotkey: false } : {}),
        });
        return;
      }
      onUpdate({
        ...button,
        [field]: value,
        ...(field === 'type' && value !== button.type
          ? {
              workingBehavior: undefined,
              notePrompt: undefined,
              recordingMode: undefined,
              extendOnRepeat: undefined,
              lagTimeSeconds: undefined,
              leadTimeSeconds: undefined,
              labelTargetMode: undefined,
              labelValue: undefined,
              groupId: undefined,
            }
          : {}),
      });
    },
    [button, onUpdate],
  );

  const handleColorChange = useCallback(
    (color: string): void => {
      setLocalColor(color);
      if (button) {
        onUpdate(
          button.type === 'native'
            ? {
                ...button,
                workingAppearance: { ...button.workingAppearance, fill: color },
              }
            : { ...button, color },
        );
      }
    },
    [button, onUpdate],
  );

  const handleInsertPlaceholder = useCallback(
    (placeholder: string): void => {
      if (!button) {
        return;
      }

      const input = nameInputRef.current;
      if (!input) {
        onUpdate({ ...button, name: button.name + placeholder });
        return;
      }

      const start = input.selectionStart ?? button.name.length;
      const end = input.selectionEnd ?? button.name.length;
      const newValue =
        button.name.slice(0, start) + placeholder + button.name.slice(end);
      onUpdate({ ...button, name: newValue });

      globalThis.setTimeout(() => {
        input.focus();
        const nextPosition = start + placeholder.length;
        input.setSelectionRange(nextPosition, nextPosition);
      }, 0);
    },
    [button, onUpdate],
  );

  const handleNumberChange = useCallback(
    (
      field: keyof CodeWindowButton,
      value: string,
      min: number,
      max: number,
    ): void => {
      if (!button) {
        return;
      }

      const nextValue = [
        'x',
        'y',
        'width',
        'height',
        'leadTimeSeconds',
        'lagTimeSeconds',
      ].includes(field)
        ? Number.parseFloat(value)
        : Number.parseInt(value, 10);
      if (Number.isFinite(nextValue)) {
        const n = Math.max(min, Math.min(max, nextValue));
        onUpdate(
          button.type === 'native' && field === 'fontSize'
            ? {
                ...button,
                workingAppearance: { ...button.workingAppearance, fontSize: n },
              }
            : { ...button, [field]: n },
        );
      }
    },
    [button, onUpdate],
  );

  return {
    button,
    onUpdate,
    onDelete,
    availableActions,
    availableLabelGroups,
    scriptPreview,
    shortcutIssue,
    linked,
    canvasWidth,
    canvasHeight,
    localColor,
    tabIndex,
    currentLabelGroup,
    nameInputRef,
    onTabChange: setTabIndex,
    setLocalColor,
    onChange: handleChange,
    onInsertPlaceholder: handleInsertPlaceholder,
    onColorChange: handleColorChange,
    onNumberChange: handleNumberChange,
  };
};
