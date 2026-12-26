import { archivedKey, workingKeyLabel } from '../../../types/settings/workingShortcut';
import { angleIndexForHotkey } from '../../../shared/media/angleView';
import { describeScriptBlock, type resolveScriptedLayout } from '../components/Controls/domain/scriptedLayout';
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
  | 'workingShortcut'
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
  const nonAngleKeys = reserved.filter((key) => angleIndexForHotkey(key.id) === null);
  const copyConflicts = new Map<B, string>();
  const signatures = new Map<string, string>();
  const positions = new Set<string>();
  const groups = new Map<string, B[]>();
  const issues: { id: string; message: string }[] = [];
  const platform = getKeyboardPlatform();
  const manuals = (buttons ?? [])
    .flatMap((button) => {
      const key = button.nativeOrigin ? button.workingShortcut?.key : button.hotkey;
      return button.type !== 'native' && key
        ? [{ button, key, chord: parseElectronKey(key, platform) }] : [];
    });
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
    else {
      const conflict = reserved.find(
        (key) =>
          JSON.stringify(parseElectronKey(key.key, platform)) === JSON.stringify(chord),
      );
      if (conflict)
        issues.push({
          id: button.id,
          message: bindingName(button) + '：既存の割当「' + conflict.label + '」を優先します。',
        });
    }
  }
  for (const button of buttons ?? []) {
    if (button.type === 'native' || button.hotkey || button.workingShortcut) continue;
    const event =
      archivedKey(button) ??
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
    const owner = findMatchingHotkey(result.chord, reserved);
    const onlyCamera = owner && angleIndexForHotkey(owner.id) !== null &&
      !findMatchingHotkey(result.chord, nonAngleKeys);
    const existing = onlyCamera ? undefined : owner;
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
    if (!button.nativeOrigin && onlyCamera) copyConflicts.set(button, owner.label);
    positions.add(positionId(result.chord));
    const id = chordId(result.chord);
    signatures.set(id, result.label);
    const group = groups.get(id) ?? [];
    group.push(button);
    groups.set(id, group);
  }
  for (const [id, group] of groups) {
    // Resolve explicit local copies before checking camera ownership.
    // A blocked copy must never silently reactivate its source.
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
  for (const [id, [button]] of groups) {
    const camera = copyConflicts.get(button);
    if (camera === undefined) continue;
    groups.delete(id);
    issues.push({
      id: button.id,
      message: bindingName(button) + '（' + signatures.get(id) + '）：既存の割当「' + camera + '」を優先します。',
    });
  }
  return { signatures, groups, positions, issues, manuals, reserved, platform };
}

// Diagnostic only. A waiting label never joins the live key listener. Check
// pending assignments against reserved keys and other buttons without altering
// which active bindings own the keyboard.
export function nativeShortcutNotices(
  projection: ReturnType<typeof resolveScriptedLayout>,
  workspaceKeys: HotkeyConfig[] | undefined,
) {
  const buttons = projection.layout?.buttons ?? [];
  const waiting: { id: string; message: string }[] = [];
  const issues: typeof waiting = [];
  const pending = buttons.filter(b =>
    (b.workingShortcut?.key || archivedKey(b)) && projection.waiting.has(b.id));
  const conflicts = new Map<string, string>();
  if (pending.length) {
    const candidates = [
      ...buttons.filter(b => !projection.unavailable.has(b.id)),
      ...pending.map(b => ({ ...b, type: 'label' as const })),
    ];
    for (const issue of resolveCodeWindowKeys(candidates, workspaceKeys).issues)
      conflicts.set(issue.id, issue.message);
  }
  for (const button of buttons) {
    const { id, nativeOrigin } = button;
    if (!nativeOrigin || !(button.workingShortcut?.key || archivedKey(button)) || !projection.unavailable.has(id)) continue;
    const key = workingKeyLabel(button);
    const name = button.name.trim() || button.scriptIdentifier?.trim() || id;
    const title = key ? name + '（' + key + '）' : name;
    const conflict = conflicts.get(id);
    if (projection.waiting.has(id) && !conflict)
      waiting.push({ id, message: title });
    else
      issues.push({ id, message: conflict ?? title + '：' + describeScriptBlock(projection, id) });
  }
  return { waiting, issues };
}
