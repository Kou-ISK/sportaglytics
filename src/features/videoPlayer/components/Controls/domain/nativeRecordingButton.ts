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
    (!timing.lagEnabled && timing.lagReactive)
  )
    return null;
  const leadTimeSeconds = timing.customLeadSeconds;
  if (!timing.lagEnabled) return { leadTimeSeconds };
  if (
    typeof timing.lagReactive !== 'boolean' ||
    !validSeconds(timing.lagSeconds) ||
    timing.lagSeconds === 0
  )
    return null;
  return {
    leadTimeSeconds,
    lagTimeSeconds: timing.lagSeconds,
    recordingMode: 'single-click',
    extendOnRepeat: timing.lagReactive,
  };
}

// Describe the validated runtime projection, never stale local fields on
// the archived button. A missing lead is not an assertion of zero seconds.
export function nativeTimingHint(button: CodeWindowButton): string | undefined {
  if (button.type !== 'action' || button.nativeOrigin?.role !== 'code') return;
  const lead = button.leadTimeSeconds === undefined ? '' : `開始前 ${button.leadTimeSeconds} 秒、`;
  if (button.recordingMode !== 'single-click') return lead + '再押下で終了';
  const repeat = button.extendOnRepeat ? '再押下で延長' : '再押下で延長なし';
  return `${lead}開始から ${button.lagTimeSeconds} 秒で自動終了（${repeat}）`;
}

export function nativeShortcutIssue(
  origin: NonNullable<CodeWindowButton['nativeOrigin']>,
  hasUnreadableShortcut: boolean,
): string | undefined {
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
  return undefined;
}

/** Validate archived behaviour before allowing the normal code/label action. */
export function projectNativeRecordingButton(
  button: CodeWindowButton,
  linked: ReadonlySet<number>,
  hasUnreadableShortcut: boolean,
): CodeWindowButton | string {
  const origin = button.nativeOrigin;
  if (!origin) return '純正ボタンの種別を確認できません。';
  const issue = nativeShortcutIssue(origin, hasUnreadableShortcut);
  if (issue) return issue;
  if (origin.role === 'unsupported')
    return 'この純正ボタンの動作を特定できません。';
  if (linked.has(origin.ref)) return 'このボタンの純正リンク動作は未対応です。';
  // Only archive fields determine recording semantics. Never inherit an
  // optional local mode from a serialized working document.
  if (origin.role === 'code') {
    const timing = nativeRecordingTiming(origin.sourceTiming);
    if (!timing) return 'このボタンの純正録画時間設定は未対応です。';
    return {
      ...button,
      type: 'action',
      recordingMode: timing.recordingMode,
      extendOnRepeat: timing.extendOnRepeat,
      leadTimeSeconds: timing.leadTimeSeconds,
      lagTimeSeconds: timing.lagTimeSeconds,
    };
  }
  return {
    ...button,
    type: 'label',
    name: origin.secondaryName ?? '',
    labelValue: button.name,
    labelTargetMode: undefined,
  };
}
