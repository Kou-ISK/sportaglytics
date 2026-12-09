import { useEffect } from 'react';
import {
  findMatchingHotkey,
  shouldYieldWorkspaceKey,
  sortHotkeysBySpecificity,
} from '../../../hooks/globalHotkeyUtils';
import type {
  CodeWindowButton,
  HotkeyConfig,
} from '../../../types/settings/coreTypes';

export function useCopiedRecordingKeys(
  buttons: CodeWindowButton[] | undefined,
  workspaceKeys: HotkeyConfig[] | undefined,
  activate: (button: CodeWindowButton) => void,
  labelMode: boolean,
): void {
  useEffect(() => {
    if (!buttons) return;
    const reserved = sortHotkeysBySpecificity(workspaceKeys ?? []);
    const handleKey = (event: KeyboardEvent): void => {
      if (
        shouldYieldWorkspaceKey(event) ||
        event.repeat ||
        event.code !== 'KeyC' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.getModifierState('CapsLock') ||
        event.getModifierState('AltGraph') ||
        event.key !== (event.shiftKey ? 'C' : 'c') ||
        findMatchingHotkey(event, reserved)
      )
        return;
      const key = event.shiftKey ? 'Shift+C' : 'C';
      const matches = buttons.filter(
        (button) =>
          button.type !== 'native' &&
          !button.hotkey &&
          button.copiedRecordingKey === key,
      );
      if (matches.length !== 1 || (labelMode && matches[0].type !== 'label'))
        return;
      event.preventDefault();
      activate(matches[0]);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activate, buttons, workspaceKeys, labelMode]);
}
