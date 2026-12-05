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
  const result = scripted.statuses.get(id);
  if (result?.status !== 'blocked')
    return 'スクリプトで指定された名前が空です。';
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
    };

  const statuses = resolveCodeWindowNames(
    source.buttons.map((button) =>
      button.type === 'native' ? { ...button, skipEvaluation: true } : button,
    ),
  );
  const unavailable = new Set<string>();
  const output = new Map<string, string>();
  const buttons = source.buttons.map((button): CodeWindowButton => {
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
    const { rename, show } = status.effects;
    if (show !== undefined) output.set(button.id, show);
    if (rename === undefined) return button;
    // A blank code/label cannot be safely written as a timeline event.
    if (!rename.trim()) {
      unavailable.add(button.id);
      return button;
    }
    return button.type === 'label'
      ? { ...button, labelValue: rename }
      : { ...button, name: rename };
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
    unavailable,
    output,
  };
};
