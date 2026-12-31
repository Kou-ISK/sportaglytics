import { angleIndexForHotkey } from '../../../shared/media/angleView';
import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import {
  findMatchingHotkey,
  matchesHotkeyEvent,
  shouldYieldWorkspaceKey,
} from '../../../hooks/globalHotkeyUtils';
import type {
  CodeWindowButton,
  HotkeyConfig,
} from '../../../types/settings/coreTypes';
import { resolveCodeWindowKeys } from './codeWindowKeyBindings';
import {
  suppressRecordingInput,
  chordId,
  positionId,
  reservedRecordingKey,
} from './recordingKeyOwnership';

export function useCodeWindowRecordingKeys(
  buttons: CodeWindowButton[] | undefined,
  workspaceKeys: HotkeyConfig[] | undefined,
  activate: (button: CodeWindowButton) => void,
  labelMode: boolean,
) {
  const [layoutMismatch, setLayoutMismatch] = useState<string>();
  const bindings = useMemo(() => resolveCodeWindowKeys(buttons, workspaceKeys), [buttons, workspaceKeys]);
  // Both window listeners must agree, regardless of their registration order.
  const ownsAngle = useCallback((event: KeyboardEvent, owner: HotkeyConfig) => {
    if (angleIndexForHotkey(owner.id) === null ||
        suppressRecordingInput(event) || reservedRecordingKey(event, bindings.platform)) return false;
    const button = bindings.groups.get(chordId(event))?.[0];
    return Boolean(button?.nativeOrigin && (!labelMode || button.type === 'label'));
  }, [bindings, labelMode]);
  // A press on the first frame after a seek must use the action for
  // that frame. A passive effect leaves the previous listener installed.
  useLayoutEffect(() => {
    setLayoutMismatch(undefined);
    if (!bindings.groups.size && !bindings.manuals.length) return;
    const handleKey = (event: KeyboardEvent): void => {
      if (
        shouldYieldWorkspaceKey(event) ||
        event.repeat ||
        suppressRecordingInput(event)
      )
        return;
      const owner = findMatchingHotkey(event, bindings.reserved);
      if (
        (owner && !ownsAngle(event, owner)) ||
        reservedRecordingKey(event, bindings.platform)
      )
        return;
      const manual = bindings.manuals.filter((m) =>
        matchesHotkeyEvent(event, m.chord),
      );
      if (manual.length > 1) {
        if (new Set(manual.map(({ chord }) => chord.key)).size > 1)
          setLayoutMismatch(
            '現在の配列で複数の手動キー割当が一致したため、実行しませんでした。',
          );
        return;
      }
      const button =
        manual[0]?.button ?? bindings.groups.get(chordId(event))?.[0];
      if (!button) {
        if (
          bindings.positions.has(positionId(event)) &&
          !['Process', 'Dead', 'Unidentified'].includes(event.key)
        )
          setLayoutMismatch(
            '現在の配列で入力された文字が保存時と異なるため、キー割当を実行しませんでした。',
          );
        return;
      }
      if (labelMode && button.type !== 'label') return;
      setLayoutMismatch(undefined);
      event.preventDefault();
      activate(button);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activate, bindings, labelMode, ownsAngle]);
  const issues = layoutMismatch
    ? [
        ...bindings.issues,
        { id: 'keyboard-layout-status', message: layoutMismatch },
      ]
    : bindings.issues;
  return { issues, ownsAngle };
}
