import { describeLocalLink } from '../../settings';
import { previewScriptReplace } from './previewScriptReplace';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../types/settings/coreTypes';
import { nativeShortcutLabel } from '../../../types/settings/nativeShortcut';
import { copiedShortcutLabel } from '../../../types/settings/archivedRecordingShortcut';
import { inspectNativeLinks } from '../../../shared/codeWindowScript/nativeLinkEvidence';
import type { BatchRenameChange } from '../../../shared/codeWindowScript/batchRename';
import { linkedStateReads } from '../components/Controls/domain/linkedStateNotice';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import {
  hasLocalAlias,
  nativeRenameTargets,
  previewNameChanges,
} from './previewBatchRename';

export const fields = {
  all: 'すべて',
  code: 'コード名',
  label: 'ラベル値',
  group: 'ラベルグループ',
  identifier: 'ボタンID',
  script: 'スクリプト',
  shortcut: 'キー割当',
  link: 'リンクと状態参照',
};
export type SearchField = keyof typeof fields;
type Field = Exclude<SearchField, 'all' | 'link'>;
type Relation = { text: string; target?: CodeWindowButton };
export type SearchRow = {
  button: CodeWindowButton;
  number: number;
  saved: Partial<Record<Field, string>>;
  relations: Relation[];
  editable: boolean;
  unique: boolean;
};

export function indexCodeWindow(layout: CodeWindowLayout): SearchRow[] {
  const { rows, blockedRefs } = inspectNativeLinks(layout);
  const fixed = nativeRenameTargets(layout, false);
  const connected = new Set(
    layout.buttonLinks?.flatMap((l) => [l.fromButtonId, l.toButtonId]),
  );
  const byId = new Map<string, CodeWindowButton | null>();
  const relations = new Map<string, Relation[]>();
  for (const b of layout.buttons) byId.set(b.id, byId.has(b.id) ? null : b);
  const add = (id: string, text: string, target?: CodeWindowButton) => {
    const list = relations.get(id) ?? [];
    list.push({
      text,
      target: target && byId.get(target.id) === target ? target : undefined,
    });
    relations.set(id, list);
  };
  for (const link of layout.buttonLinks ?? []) {
    const from = byId.get(link.fromButtonId);
    const to = byId.get(link.toButtonId);
    if (!from || !to || from === to) {
      for (const id of new Set([link.fromButtonId, link.toButtonId]))
        add(id, 'リンクの両端を特定できません');
      continue;
    }
    const text = describeLocalLink(link, from, to);
    add(from.id, text, to);
    add(to.id, text, from);
  }
  for (const { link, from, to, issues } of rows) {
    const note =
      'リンク #' + link.ref + '・保存値 ' + link.kind + '（動作未確認）';
    const direction = '保存順 #' + link.from + ' → #' + link.to;
    const label =
      note + '・' + direction + (issues.length ? '・' + issues.join('、') : '');
    if (from) add(from.id, label, issues.length ? undefined : to);
    if (to && to !== from) add(to.id, label, issues.length ? undefined : from);
  }
  if (rows.length) {
    const { statuses } = resolveRecordingLayout(layout);
    for (const [id, reads] of linkedStateReads(layout, statuses)) {
      for (const { line, targetId } of reads) {
        add(id, line + '行目の STATE 参照先', byId.get(targetId) ?? undefined);
        add(
          targetId,
          'STATE の参照元（' + line + '行目）',
          byId.get(id) ?? undefined,
        );
      }
    }
  }
  return layout.buttons.map((button, index) => {
    const {
      id,
      type,
      nativeOrigin: origin,
      scriptIdentifier,
      scriptSource,
    } = button;
    const native = type === 'native';
    const label = native ? origin?.role === 'label' : type === 'label';
    const unique = byId.get(id) === button;
    const editable =
      unique &&
      !scriptSource?.trim() &&
      !connected.has(id) &&
      (native ? fixed.has(id) : !origin);
    const related = relations.get(id) ?? [];
    if (origin && blockedRefs.has(origin.ref) && !related.length)
      related.push({ text: '純正の参照先を特定できません' });
    const saved: SearchRow['saved'] = {
      identifier: scriptIdentifier,
      script: scriptSource,
      shortcut: native
        ? nativeShortcutLabel(origin?.shortcut)
        : button.hotkey || copiedShortcutLabel(button),
    };
    if (label) {
      saved.label = native ? button.name : button.labelValue;
      saved.group = native ? origin?.secondaryName : button.name;
    } else if (!native || origin?.role === 'code') saved.code = button.name;
    return {
      button,
      number: index + 1,
      saved,
      relations: related,
      editable,
      unique,
    };
  });
}

export function searchButtons(
  rows: SearchRow[],
  field: SearchField,
  needle: string,
): SearchRow[] {
  return rows.filter(({ button, saved, relations }) => {
    if (field === 'link' && !relations.length) return false;
    if (field === 'all' || field === 'link')
      return (
        [button.name, ...Object.values(saved)].some((v) =>
          v?.includes(needle),
        ) || relations.some((r) => r.text.includes(needle))
      );
    return !!saved[field] && saved[field]?.includes(needle);
  });
}

export function replaceButtons(
  layout: CodeWindowLayout,
  field: SearchField,
  needle: string,
  replacement: string,
  one?: string,
): ReturnType<typeof previewNameChanges> {
  const fail = (error: string) => ({ ok: false as const, error });
  if (field === 'identifier' || field === 'script')
    return previewScriptReplace(layout, field, needle, replacement, one);
  if (field !== 'code' && field !== 'label' && field !== 'group')
    return fail('保存名の種類を選んでください。');
  if (!needle.trim() || needle === replacement)
    return fail('検索文字と異なる文字を指定してください。');
  const matches = searchButtons(indexCodeWindow(layout), field, needle).filter(
    (r) => one === undefined || one === r.button.id,
  );
  if (!matches.length) return fail('対象がありません。');
  const edits = new Map<string, CodeWindowButton>();
  const changes: BatchRenameChange[] = [];
  for (const { button, number, saved, editable } of matches) {
    if (!editable)
      return fail(
        number +
          ' 番はリンク、スクリプトまたは未確認の設定があるため、一括変更できません。',
      );
    const before = saved[field];
    if (!before) return fail('保存名が空です。');
    // Literal replacement, no patterns, capture expansion or empty group conversion.
    const parts = before.split(needle);
    if (
      before.length +
        (parts.length - 1) * (replacement.length - needle.length) >
      4096
    )
      return fail('置換後の名前は4096文字以内にしてください。');
    const after = parts.join(replacement);
    if (
      !after ||
      after.trim() !== after ||
      /[\x00-\x1f]/.test(after) ||
      after.includes('${')
    )
      return fail('空欄・前後の空白・制御文字・プレースホルダーは使えません。');
    if (button.type !== 'native' && [before, after].some(hasLocalAlias))
      return fail('チーム名の置換を含むボタンは個別に確認してください。');
    const next = { ...button };
    if (field === 'group' && button.type === 'native') {
      // Keep the archived secondary name. Only create one quoted literal,
      // visible in the preview, never edit or append to an authored script.
      if (button.scriptSource || /["'\\\u2028\u2029]/.test(after))
        return fail(
          '純正ラベルのグループには引用符とバックスラッシュを使用できません。',
        );
      next.scriptSource = 'RENAME GROUP "' + after + '"';
    } else if (field === 'label' && button.type === 'label')
      next.labelValue = after;
    else next.name = after;
    edits.set(button.id, next);
    changes.push({
      id: button.id,
      identifier: button.scriptIdentifier || String(number),
      before,
      after,
    });
  }
  const next = {
    ...layout,
    buttons: layout.buttons.map((b) => edits.get(b.id) ?? b),
  };
  return previewNameChanges(layout, next, changes, true);
}
