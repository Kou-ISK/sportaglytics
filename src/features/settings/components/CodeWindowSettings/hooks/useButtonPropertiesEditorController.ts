import { copiedShortcutLabel } from '../../../../../types/settings/archivedRecordingShortcut';
import {
  capturePortableShortcut,
  getKeyboardPlatform,
  formatShortcutLabel,
} from '../../../../../utils/platformShortcut';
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
  canvasWidth = 800,
  canvasHeight = 600,
}: ButtonPropertiesEditorProps): ButtonPropertiesEditorViewProps => {
  const [localColor, setLocalColor] = useState(button?.color || '');
  const [tabIndex, setTabIndex] = useState(0);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [isCapturingHotkey, setIsCapturingHotkey] = useState(false);
  const [capturedHotkey, setCapturedHotkey] = useState('');

  const inheritedLabel = button ? copiedShortcutLabel(button) : '';
  useEffect(() => {
    setLocalColor(button?.color || '');
    setCapturedHotkey(button?.hotkey || inheritedLabel);
    setIsCapturingHotkey(false);
  }, [button?.id, button?.color, button?.hotkey, inheritedLabel]);

  useEffect(() => {
    if (!isCapturingHotkey) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing || event.keyCode === 229 || event.repeat ||
          event.getModifierState('AltGraph') || ['Dead', 'Process', 'Unidentified'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();

      if (event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
        setIsCapturingHotkey(false);
        setCapturedHotkey(button?.hotkey || inheritedLabel);
        return;
      }

      if (['Meta', 'Control', 'Alt', 'Shift'].includes(event.key)) {
        return;
      }

      const keyCombo = capturePortableShortcut(event, getKeyboardPlatform());
      setCapturedHotkey(keyCombo);
      setIsCapturingHotkey(false);

      if (button) {
        onUpdate({ ...button, copiedRecordingKey: undefined, copiedShortcutEvent: undefined, hotkey: keyCombo });
      }
    };

    globalThis.addEventListener('keydown', handleKeyDown);
    return () => {
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, [button, inheritedLabel, isCapturingHotkey, onUpdate]);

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

      if (field === 'hotkey') {
        onUpdate({ ...button, hotkey: typeof value === 'string' ? value : undefined, copiedRecordingKey: undefined, copiedShortcutEvent: undefined, ...(!value ? {showHotkey:false} : {}) });
        return;
      }
      onUpdate({ ...button, [field]: value });
    },
    [button, onUpdate],
  );

  const handleColorChange = useCallback(
    (color: string): void => {
      setLocalColor(color);
      if (button) {
        onUpdate({ ...button, color });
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

      const nextValue = ['x', 'y', 'width', 'height'].includes(field)
        ? Number.parseFloat(value)
        : Number.parseInt(value, 10);
      if (Number.isFinite(nextValue)) {
        onUpdate({
          ...button,
          [field]: Math.max(min, Math.min(max, nextValue)),
        });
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
    canvasWidth,
    canvasHeight,
    localColor,
    tabIndex,
    currentLabelGroup,
    nameInputRef,
    capturedHotkey: inheritedLabel && !button?.hotkey ? inheritedLabel : formatShortcutLabel(capturedHotkey, getKeyboardPlatform()),
    isCapturingHotkey,
    onTabChange: setTabIndex,
    setLocalColor,
    setIsCapturingHotkey,
    setCapturedHotkey,
    onChange: handleChange,
    onInsertPlaceholder: handleInsertPlaceholder,
    onColorChange: handleColorChange,
    onNumberChange: handleNumberChange,
  };
};
