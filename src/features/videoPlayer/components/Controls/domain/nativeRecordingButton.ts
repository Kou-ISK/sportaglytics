import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';
import type { NativeButtonTiming } from '../../../../../types/settings/nativeDraft';
import { resolveArchivedShortcut } from '../../../../../types/settings/archivedRecordingShortcut';

const validSeconds = (value: number | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Project known archive timing onto the existing media-clock recording session. */
export function nativeRecordingTiming(
  timing?: NativeButtonTiming,
): Pick<
  CodeWindowButton,
  'leadTimeSeconds' | 'lagTimeSeconds' | 'recordingMode' | 'extendOnRepeat'
> | null {
  if (!timing) return {};
  if (
    !timing.lagEnabled &&
    !timing.lagReactive &&
    (!timing.customLeadEnabled || timing.customLeadSeconds === 0)
  )
    return {};
  // A disabled custom lead can inherit a window-wide value. Apply timed
  // recordings only when the actual lead duration is explicit.
  if (
    !timing.customLeadEnabled ||
    !validSeconds(timing.customLeadSeconds) ||
    timing.lagEnabled === undefined ||
    timing.lagReactive
  )
    return null;
  const leadTimeSeconds = timing.customLeadSeconds;
  if (!timing.lagEnabled) return { leadTimeSeconds };
  if (
    timing.lagReactive !== false ||
    !validSeconds(timing.lagSeconds) ||
    timing.lagSeconds === 0
  )
    return null;
  return {
    leadTimeSeconds,
    lagTimeSeconds: timing.lagSeconds,
    recordingMode: 'single-click',
    extendOnRepeat: false,
  };
}

/** Validate archived behaviour before allowing the normal code/label action. */
export function nativeRecordingIssue(
  button: CodeWindowButton,
  linked: ReadonlySet<number>,
  hasUnreadableShortcut: boolean,
): string | undefined {
  const origin = button.nativeOrigin;
  if (!origin) return '純正ボタンの種別を確認できません。';
  if (origin.shortcut) {
    const key = resolveArchivedShortcut(origin.shortcut);
    if ('reason' in key) return key.reason;
  } else if (origin.shortcutReadStatus === 'unreadable') {
    return 'このボタンの純正キー割当を読み取れません。';
  } else if (
    hasUnreadableShortcut &&
    origin.shortcutReadStatus !== 'unassigned'
  ) {
    return '元の文書に読み取れないキーがあり、このボタンが未割当か確認できません。';
  }
  if (origin.role === 'unsupported')
    return 'この純正ボタンの動作を特定できません。';
  if (linked.has(origin.ref)) return 'このボタンの純正リンク動作は未対応です。';
  if (
    origin.role === 'code' &&
    nativeRecordingTiming(origin.sourceTiming) === null
  )
    return 'このボタンの純正録画時間設定は未対応です。';
  if (!button.name.trim()) return '記録する名前が空です。';
  if (origin.role === 'label' && !origin.secondaryName?.trim())
    return 'ラベルグループが指定されていません。';
  return undefined;
}
