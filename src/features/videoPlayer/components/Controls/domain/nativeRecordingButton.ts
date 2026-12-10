import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';
import { resolveArchivedShortcut } from '../../../../../types/settings/archivedRecordingShortcut';

/** Validate archived behaviour before allowing the normal code/label action. */
export function nativeRecordingIssue(
  button: CodeWindowButton,
  linked: ReadonlySet<number>,
): string | undefined {
  const origin = button.nativeOrigin;
  if (!origin?.shortcut) return 'このボタンにはキー割当がありません。';
  const key = resolveArchivedShortcut(origin.shortcut);
  if ('reason' in key) return key.reason;
  if (origin.role === 'unsupported')
    return 'この純正ボタンの動作を特定できません。';
  if (linked.has(origin.ref)) return 'このボタンの純正リンク動作は未対応です。';
  const timing = origin.sourceTiming;
  if (
    origin.role === 'code' &&
    (timing?.lagReactive ||
      (timing?.customLeadEnabled && timing.customLeadSeconds !== 0) ||
      (timing?.lagEnabled && timing.lagSeconds !== 0))
  )
    return 'このボタンの純正録画時間設定は未対応です。';
  if (!button.name.trim()) return '記録する名前が空です。';
  if (origin.role === 'label' && !origin.secondaryName?.trim())
    return 'ラベルグループが指定されていません。';
  return undefined;
}
