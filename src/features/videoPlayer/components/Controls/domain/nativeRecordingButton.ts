import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';
import type { NativeButtonTiming, NativeDraft } from '../../../../../types/settings/nativeDraft';
import { resolveArchivedShortcut } from '../../../../../types/settings/archivedRecordingShortcut';

const validSeconds = (value: number | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

type RecordingTiming = Pick<
  CodeWindowButton,
  'leadTimeSeconds' | 'lagTimeSeconds' | 'recordingMode' | 'extendOnRepeat'
>;

/** A stored duration can survive disabling a setting. Its presence alone
 * tells us neither to apply it nor to start a default two-press interval. */
function resolveTiming(
  timing?: NativeButtonTiming,
  draft?: NativeDraft,
): RecordingTiming | string {
  const {
    customLeadEnabled,
    customLeadSeconds,
    lagEnabled,
    lagSeconds,
    lagReactive,
  } = timing ?? {};
  if (lagEnabled === undefined && lagSeconds !== undefined)
    return '自動終了の有効・無効が不明です。';
  if (customLeadEnabled === undefined && customLeadSeconds !== undefined)
    return '個別の開始前時間の有効・無効が不明です。';
  // Re-activate only modifies an enabled Lag. A saved switch and duration
  // can survive unchecking Lag. Never infer either enable bit from them.
  if (lagReactive && lagEnabled === undefined)
    return '自動終了の有効・無効が不明です。';
  if (lagReactive && lagEnabled === false && customLeadEnabled === undefined)
    return '個別の開始前時間の有効・無効が不明です。';
  let leadTimeSeconds = customLeadSeconds;
  if (!customLeadEnabled) {
    if (draft?.omittedWindowFields.includes('m_defaultLeadTime'))
      return 'ウィンドウの開始前時間を読み取れません。';
    // Legacy manual buttons without either declaration retain press-to-press
    // timing. A stored window value needs an explicit opt-out of custom Lead.
    if (draft?.defaultLeadSeconds === undefined)
      return lagEnabled ? '自動終了に必要な開始前時間が確定できません。' : {};
    if (customLeadEnabled !== false)
      return '個別の開始前時間の有効・無効が不明です。';
    leadTimeSeconds = draft.defaultLeadSeconds;
  }
  if (!validSeconds(leadTimeSeconds))
    return '有効な開始前秒数を読み取れません。';
  if (lagEnabled === undefined) return '自動終了の有効・無効が不明です。';
  if (!lagEnabled) return { leadTimeSeconds };
  if (!validSeconds(lagSeconds) || lagSeconds === 0)
    return '自動終了には正の秒数が必要です。';
  if (typeof lagReactive !== 'boolean')
    return '再押下で延長するかどうかが不明です。';
  return {
    leadTimeSeconds,
    lagTimeSeconds: lagSeconds,
    recordingMode: 'single-click',
    extendOnRepeat: lagReactive,
  };
}

export function nativeRecordingTiming(
  timing?: NativeButtonTiming,
  draft?: NativeDraft,
): RecordingTiming | null {
  const resolved = resolveTiming(timing, draft);
  return typeof resolved === 'string' ? null : resolved;
}

// Describe the validated runtime projection, never stale local fields on
// the archived button. A missing lead is not an assertion of zero seconds.
export function nativeTimingHint(button: CodeWindowButton): string | undefined {
  if (button.type !== 'action' || button.nativeOrigin?.role !== 'code') return;
  const lead =
    button.leadTimeSeconds === undefined
      ? button.nativeOrigin.sourceTiming?.customLeadEnabled === false
        ? '既定の開始前時間は不明（押下位置から記録）、'
        : ''
      : button.nativeOrigin.sourceTiming?.customLeadEnabled === false
        ? `ウィンドウ既定の開始前 ${button.leadTimeSeconds} 秒、`
        : `開始前 ${button.leadTimeSeconds} 秒、`;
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
  draft?: NativeDraft,
): CodeWindowButton | string {
  const origin = button.nativeOrigin;
  if (!origin) return '純正ボタンの種別を確認できません。';
  const issue = nativeShortcutIssue(origin, hasUnreadableShortcut);
  if (issue) return issue;
  if (origin.role === 'unsupported')
    return 'この純正ボタンの動作を特定できません。';
  if (linked.has(origin.ref)) return 'このボタンの純正リンク動作は未対応です。';
  if (origin.scriptRegularExpression === true || origin.scriptRegularExpression === 'unreadable')
    return '純正のスクリプト設定を安全に解釈できません。';
  // Only archive fields determine recording semantics. Never inherit an
  // optional local mode from a serialized working document.
  if (origin.role === 'code') {
    const timing = resolveTiming(origin.sourceTiming, draft);
    if (typeof timing === 'string')
      return 'このボタンの純正録画時間設定は未対応です。' + timing;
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
