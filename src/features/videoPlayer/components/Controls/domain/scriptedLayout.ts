import { nativeRecordingIssue, nativeRecordingTiming } from './nativeRecordingButton';
import { resolveCodeWindowNames } from '../../../../../shared/codeWindowScript/resolveNames';
import type { ResolvedButtonScript } from '../../../../../shared/codeWindowScript/resolveNames';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';

type ScriptedLayout = {
  layout: CodeWindowLayout | null;
  statuses: ReadonlyMap<string, ResolvedButtonScript>;
  unavailable: ReadonlySet<string>;
  output: ReadonlyMap<string, string>;
  nativeIssues: ReadonlyMap<string, string>;
};

const EMPTY_STATUS = new Map<string, ResolvedButtonScript>();
const EMPTY_UNAVAILABLE = new Set<string>();
const EMPTY_OUTPUT = new Map<string, string>();

const issueLabels = {
  limit: '実行上限を超えています',
  syntax: '構文を解釈できません',
  unsupported: '未対応の命令です',
  'missing-id': '参照先のボタンIDがありません',
  'ambiguous-id': '参照先のボタンIDが重複しています',
  'undefined-variable': '未定義の変数があります',
  'scripted-dependency': '別スクリプトによる名前は参照できません',
} as const;

export const describeScriptBlock = (
  scripted: ScriptedLayout,
  id: string,
): string => {
  const issue = scripted.nativeIssues.get(id);
  if (issue) return issue;
  const result = scripted.statuses.get(id);
  if (result?.status !== 'blocked') {
    if (
      result?.status === 'resolved' &&
      result.effects.renameGroup !== undefined
    )
      return 'RENAME GROUP は名前と値が空でないラベルボタンにのみ使えます。';
    return 'スクリプトで指定された名前が空です。';
  }
  const { line, code, identifier } = result.issue;
  // Only presentation is bounded; matching still uses the entire literal ID.
  const characters = Array.from(identifier ?? '');
  const reference = characters.length
    ? `（ID:「${characters.slice(0, 80).join('')}${characters.length > 80 ? '…' : ''}」）`
    : '';
  return `スクリプト ${line}行目：${issueLabels[code]}${reference}。`;
};

/** A projection for coding. Never write it back to the layout or timeline. */
export const resolveScriptedLayout = (
  source: CodeWindowLayout | null,
  enableNativeRecording = false,
): ScriptedLayout => {
  if (
    !source?.buttons.some(
      ({ scriptSource, type }) => type === 'native' || scriptSource?.trim(),
    )
  )
    return {
      layout: source,
      statuses: EMPTY_STATUS,
      unavailable: EMPTY_UNAVAILABLE,
      output: EMPTY_OUTPUT,
      nativeIssues: EMPTY_OUTPUT,
    };

  const nativeIssues = new Map<string, string>();
  const linked = new Set(source.nativeDraft?.links.flatMap(link => [link.from, link.to]));
  const direct = new Set<string>();
  if (enableNativeRecording && source.nativeDraft) {
    const hasUnreadableShortcut = source.nativeDraft.omittedButtonFields.includes('m_hotkey');
    for (const button of source.buttons) {
      if (button.type !== 'native' || !button.nativeOrigin) continue;
      const issue = nativeRecordingIssue(button, linked, hasUnreadableShortcut);
      if (issue) nativeIssues.set(button.id, issue);
      else direct.add(button.id);
    }
  }
  const statuses = resolveCodeWindowNames(
    source.buttons.map((button) =>
      button.type === 'native' && !direct.has(button.id) ? { ...button, skipEvaluation: true } : button,
    ),
  );
  const unavailable = new Set<string>();
  const output = new Map<string, string>();
  const buttons = source.buttons.map((sourceButton): CodeWindowButton => {
    let button = sourceButton;
    if (direct.has(button.id) && button.nativeOrigin) {
      button = button.nativeOrigin.role === 'code'
        ? { ...button, type: 'action', ...nativeRecordingTiming(button.nativeOrigin.sourceTiming) }
        : { ...button, type: 'label', name: button.nativeOrigin.secondaryName!, labelValue: button.name };
    }
    if (button.type === 'native') {
      unavailable.add(button.id);
      const { hotkey: _hotkey, showHotkey: _showHotkey, ...inert } = button;
      return inert;
    }
    const status = statuses.get(button.id);
    if (!status || status.status === 'original') return button;
    if (status.status === 'blocked') {
      unavailable.add(button.id);
      return button;
    }
    const { rename, renameGroup, show } = status.effects;
    // A group write applies only to labels. Never run part of a mismatched
    // script or silently record a label with a blank group/value.
    if (
      (rename !== undefined && !rename.trim()) ||
      (renameGroup !== undefined &&
        (button.type !== 'label' ||
          !renameGroup.trim() ||
          !(rename ?? button.labelValue)?.trim()))
    ) {
      unavailable.add(button.id);
      return button;
    }
    if (show !== undefined) output.set(button.id, show);
    if (rename === undefined && renameGroup === undefined) return button;
    return button.type === 'label'
      ? {
          ...button,
          name: renameGroup ?? button.name,
          labelValue: rename ?? button.labelValue,
        }
      : { ...button, name: rename ?? button.name };
  });

  return {
    layout: {
      ...source,
      buttons,
      buttonLinks: source.buttonLinks?.filter(
        ({ fromButtonId, toButtonId }) =>
          !unavailable.has(fromButtonId) && !unavailable.has(toButtonId),
      ),
    },
    statuses,
    nativeIssues,
    unavailable,
    output,
  };
};
