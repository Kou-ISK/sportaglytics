import { useEffect, useMemo, useState } from 'react';
import {
  findMatchingHotkey,
  shouldYieldWorkspaceKey,
  sortHotkeysBySpecificity,
} from '../../../hooks/globalHotkeyUtils';
import type {
  CodeWindowButton,
  HotkeyConfig,
} from '../../../types/settings/coreTypes';
import {
  legacyRecordingEvent,
  resolveArchivedShortcut,
} from '../../../types/settings/archivedRecordingShortcut';
import { getKeyboardPlatform } from '../../../utils/platformShortcut';
import {
  chordId,
  positionId,
  reservedRecordingKey,
} from './recordingKeyOwnership';

export function useCopiedRecordingKeys(
  buttons: CodeWindowButton[] | undefined,
  workspaceKeys: HotkeyConfig[] | undefined,
  activate: (button: CodeWindowButton) => void,
  labelMode: boolean,
) {
  const [layoutMismatch, setLayoutMismatch] = useState<string>();
  const bindings = useMemo(() => {
    const reserved = sortHotkeysBySpecificity(workspaceKeys ?? []);
    const positions = new Set<string>();
    const groups = new Map<string, CodeWindowButton[]>();
    const issues: { id: string; message: string }[] = [];
    const platform = getKeyboardPlatform();
    for (const button of buttons ?? []) {
      if (button.type === 'native' || button.hotkey) continue;
      const event =
        button.copiedShortcutEvent ??
        (button.copiedRecordingKey &&
          legacyRecordingEvent(button.copiedRecordingKey));
      if (!event) continue;
      const result = resolveArchivedShortcut(event);
      if ('reason' in result) {
        issues.push({
          id: button.id,
          message: button.name + '：' + result.reason,
        });
        continue;
      }
      const existing = findMatchingHotkey(result.chord, reserved);
      const reason =
        reservedRecordingKey(result.chord, platform) ??
        (existing && '既存の割当「' + existing.label + '」を優先します。');
      if (reason) {
        issues.push({
          id: button.id,
          message: button.name + '（' + result.label + '）：' + reason,
        });
        continue;
      }
      positions.add(positionId(result.chord));
      const id = chordId(result.chord);
      const group = groups.get(id) ?? [];
      group.push(button);
      groups.set(id, group);
    }
    for (const [id, group] of groups) {
      if (group.length < 2) continue;
      groups.delete(id);
      for (const button of group)
        issues.push({
          id: button.id,
          message: button.name + '：コピー間で同じキーが重複しています。',
        });
    }
    return { groups, positions, issues };
  }, [buttons, workspaceKeys]);
  useEffect(() => {
    setLayoutMismatch(undefined);
    if (!bindings.groups.size) return;
    const handleKey = (event: KeyboardEvent): void => {
      if (
        shouldYieldWorkspaceKey(event) ||
        event.repeat ||
        event.getModifierState('CapsLock') ||
        event.getModifierState('AltGraph') ||
        (event.getModifierState('Fn') &&
          !/^(F\d+|Arrow\w+|Insert|Delete|Home|End|PageUp|PageDown)$/.test(
            event.code,
          ))
      )
        return;
      const button = bindings.groups.get(chordId(event))?.[0];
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
  }, [activate, bindings, labelMode]);
  return layoutMismatch
    ? [
        ...bindings.issues,
        { id: 'keyboard-layout-status', message: layoutMismatch },
      ]
    : bindings.issues;
}
