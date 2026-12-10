import { useEffect, useMemo, useState } from 'react';
import {
  findMatchingHotkey,
  matchesHotkeyEvent,
  parseElectronKey,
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

export function useCodeWindowRecordingKeys(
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
    const manuals = (buttons ?? [])
      .filter((b) => b.type !== 'native' && b.hotkey)
      .map((button) => ({
        button,
        chord: parseElectronKey(button.hotkey!, platform),
      }));
    const manualCounts = new Map<string, number>();
    for (const { chord } of manuals) {
      const id = JSON.stringify(chord);
      manualCounts.set(id, (manualCounts.get(id) ?? 0) + 1);
    }
    for (const { button, chord } of manuals) {
      if ((manualCounts.get(JSON.stringify(chord)) ?? 0) > 1)
        issues.push({
          id: button.id,
          message: button.name + '：ボタン間で同じキーが重複しています。',
        });
      else if (
        reserved.some(
          (key) =>
            JSON.stringify(parseElectronKey(key.key)) === JSON.stringify(chord),
        )
      )
        issues.push({
          id: button.id,
          message: button.name + '：既存の割当を優先します。',
        });
    }
    for (const button of buttons ?? []) {
      if (button.type === 'native' || button.hotkey) continue;
      const event =
        button.nativeOrigin?.shortcut ??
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
        (existing && '既存の割当「' + existing.label + '」を優先します。') ??
        (manuals.some((m) => matchesHotkeyEvent(result.chord, m.chord))
          ? '手動のキー割当を優先します。'
          : undefined);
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
      // v0.32 documents can already have an explicitly created local copy
      // with the same key. Preserve that user's choice ahead of imported defaults.
      const copies = group.filter((button) => !button.nativeOrigin);
      const winner = copies.length === 1 ? copies[0] : undefined;
      if (winner) groups.set(id, [winner]);
      else groups.delete(id);
      for (const button of group.filter((b) => b !== winner))
        issues.push({
          id: button.id,
          message:
            button.name +
            (winner
              ? '：明示的に設定したローカルの割当を優先します。'
              : '：ボタン間で同じキーが重複しています。'),
        });
    }
    return { groups, positions, issues, manuals, reserved, platform };
  }, [buttons, workspaceKeys]);
  useEffect(() => {
    setLayoutMismatch(undefined);
    if (!bindings.groups.size && !bindings.manuals.length) return;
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
      if (
        findMatchingHotkey(event, bindings.reserved) ||
        reservedRecordingKey(event, bindings.platform)
      )
        return;
      const manual = bindings.manuals.filter((m) =>
        matchesHotkeyEvent(event, m.chord),
      );
      if (manual.length > 1) return;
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
  }, [activate, bindings, labelMode]);
  return layoutMismatch
    ? [
        ...bindings.issues,
        { id: 'keyboard-layout-status', message: layoutMismatch },
      ]
    : bindings.issues;
}
