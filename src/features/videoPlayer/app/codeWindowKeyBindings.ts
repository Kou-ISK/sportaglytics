import {
  findMatchingHotkey,
  matchesHotkeyEvent,
  parseElectronKey,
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

type BindingButton = Pick<
  CodeWindowButton,
  | 'id'
  | 'name'
  | 'labelValue'
  | 'type'
  | 'hotkey'
  | 'nativeOrigin'
  | 'copiedShortcutEvent'
  | 'copiedRecordingKey'
>;

const bindingName = (button: BindingButton): string =>
  button.name || button.labelValue || button.id;

export function resolveCodeWindowKeys<B extends BindingButton>(
  buttons: B[] | undefined,
  workspaceKeys: HotkeyConfig[] | undefined,
) {
  const reserved = sortHotkeysBySpecificity(workspaceKeys ?? []);
  const signatures = new Map<string, string>();
  const positions = new Set<string>();
  const groups = new Map<string, B[]>();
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
        message: bindingName(button) + '：ボタン間で同じキーが重複しています。',
      });
    else if (
      reserved.some(
        (key) =>
          JSON.stringify(parseElectronKey(key.key)) === JSON.stringify(chord),
      )
    )
      issues.push({
        id: button.id,
        message: bindingName(button) + '：既存の割当を優先します。',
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
        message: bindingName(button) + '：' + result.reason,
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
        message: bindingName(button) + '（' + result.label + '）：' + reason,
      });
      continue;
    }
    positions.add(positionId(result.chord));
    const id = chordId(result.chord);
    signatures.set(id, result.label);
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
          bindingName(button) +
          (winner
            ? '：明示的に設定したローカルの割当を優先します。'
            : '：ボタン間で同じキーが重複しています。'),
      });
  }
  return { signatures, groups, positions, issues, manuals, reserved, platform };
}
