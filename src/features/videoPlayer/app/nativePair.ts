import { archivedKey } from '../../../types/settings/workingShortcut';
import {
  inspectNativeLinks,
  type NativeLinkEvidence,
} from '../../../shared/codeWindowScript/nativeLinkEvidence';
import type {
  CodeWindowButton,
  CodeWindowLayout,
  HotkeyConfig,
} from '../../../types/settings/coreTypes';
import { resolveArchivedShortcut } from '../../../types/settings/archivedRecordingShortcut';
import { containsUnresolvedTeamPlaceholder } from '../../../utils/teamPlaceholder';
import { nativeRecordingTiming } from '../components/Controls/domain/nativeRecordingButton';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from '../components/Controls/gateways/codeWindowRuntimeFileGateway';
import { resolveCodeWindowKeys } from './codeWindowKeyBindings';
import { positionId } from './recordingKeyOwnership';

type Pair = NativeLinkEvidence & {
  from: CodeWindowButton;
  to: CodeWindowButton;
};
export type PairMode =
  | 'exclusive'
  | 'start'
  | 'reverse-start'
  | 'deactivate'
  | 'reverse-deactivate'
  | 'label-after'
  | 'restrict'
  | 'label-stop';

export function pairModes({
  from,
  to,
}: Pair): { mode: PairMode; title: string }[] {
  const a = from.name,
    b = to.name;
  if (
    from.nativeOrigin?.role === 'label' ||
    to.nativeOrigin?.role === 'label'
  ) {
    const [label, code] = from.nativeOrigin?.role === 'label' ? [a, b] : [b, a];
    return [
      {
        mode: 'label-after',
        title:
          code + ' の起動時に ' + label + ' を付ける（手動時は通常ラベル）',
      },
      { mode: 'restrict', title: label + ' の付与先を ' + code + ' に限定' },
      { mode: 'label-stop', title: label + ' を付けて ' + code + ' を停止' },
    ];
  }
  return [
    { mode: 'exclusive', title: '排他：' + a + ' ↔ ' + b },
    { mode: 'start', title: '起動：' + a + ' → ' + b },
    { mode: 'reverse-start', title: '起動：' + b + ' → ' + a },
    { mode: 'deactivate', title: '停止：' + a + ' → ' + b },
    { mode: 'reverse-deactivate', title: '停止：' + b + ' → ' + a },
  ];
}
type Preview =
  | { reason: string }
  | {
      layout: CodeWindowLayout;
      controls: { name: string; key: string; lead?: number }[];
      otherLinks: number;
    };

// Identify neighbours only. A pair's file order and kind are never an instruction.
// Do not offer parallel, reversed, dangling or ambiguous records as a single edge.
export function nativePairs(
  layout: CodeWindowLayout,
  source: CodeWindowButton,
): Pair[] {
  const draft = layout.nativeDraft;
  if (
    !draft ||
    draft.isReadOnly ||
    !source.nativeOrigin ||
    source.nativeOrigin.role === 'unsupported'
  )
    return [];
  const refs = new Map<number, number>();
  const rows = inspectNativeLinks(layout).rows;
  const ref = source.nativeOrigin.ref;
  for (const { link } of rows) {
    if (link.from !== ref && link.to !== ref) continue;
    const peer = link.from === ref ? link.to : link.from;
    refs.set(peer, (refs.get(peer) ?? 0) + 1);
  }
  return rows.filter((row): row is Pair => {
    const { from, to, link, issues } = row;
    return (
      issues.length === 0 &&
      (from === source || to === source) &&
      !!from?.nativeOrigin &&
      !!to?.nativeOrigin &&
      (from.nativeOrigin.role === 'code' || to.nativeOrigin.role === 'code') &&
      from.nativeOrigin.role !== 'unsupported' &&
      to.nativeOrigin.role !== 'unsupported' &&
      refs.get(link.from === ref ? link.to : link.from) === 1
    );
  });
}

// Explicit user authorship, separate from the native classification channel.
// Append exactly one explicit local link. The archived graph, its blocked
// endpoints and STATE operands stay intact, even for a mixed component.
export function previewNativePair(
  layout: CodeWindowLayout,
  source: CodeWindowButton,
  edge: NativeLinkEvidence['link'],
  ids: readonly [string, string, string],
  mode: PairMode,
  workspaceKeys?: HotkeyConfig[],
): Preview {
  const pair = nativePairs(layout, source).find((row) => row.link === edge);
  const draft = layout.nativeDraft;
  if (
    !pair ||
    !draft ||
    !isCodeWindowFilePayload(createCodeWindowFilePayload(layout))
  )
    return { reason: '参照先を一意に確認できません。' };
  if (!pairModes(pair).some((option) => option.mode === mode))
    return { reason: 'この組み合わせには設定できません。' };
  const reverse =
    mode === 'reverse-start' ||
    mode === 'reverse-deactivate' ||
    (mode === 'label-after' ? pair.from : pair.to).nativeOrigin?.role ===
      'label';
  const members = reverse ? [pair.to, pair.from] : [pair.from, pair.to];
  const type =
    mode === 'label-after'
      ? 'label-after'
      : mode === 'exclusive' || mode === 'restrict'
        ? 'exclusive'
        : mode === 'start' || mode === 'reverse-start'
          ? 'start'
          : 'deactivate';
  const links = layout.buttonLinks ?? [];
  if (
    new Set(ids).size !== 3 ||
    ids.some(
      (id) =>
        !id ||
        links.some((l) => l.id === id) ||
        layout.buttons.some((b) => b.id === id),
    )
  )
    return { reason: '追加先のIDが重複しています。' };
  const y =
    layout.buttons.reduce((bottom, b) => Math.max(bottom, b.y + b.height), 0) +
    8;
  const canvasHeight = Math.max(layout.canvasHeight, y + 40);
  const canvasWidth = Math.max(layout.canvasWidth, 312);
  if (
    layout.buttons.length > 2046 ||
    ![canvasHeight, canvasWidth].every((n) => Number.isFinite(n) && n <= 65536)
  )
    return { reason: 'キャンバスの上限を超えます。' };
  const copies: CodeWindowButton[] = [];
  const controls = [];
  const names = new Set(
    layout.buttons
      .filter(
        (b) =>
          !members.includes(b) &&
          (b.type === 'action' || b.nativeOrigin?.role === 'code'),
      )
      .map((b) => b.name.trim()),
  );
  const occupied = new Set<string>();
  for (const b of layout.buttons) {
    if (members.includes(b)) continue;
    const saved = archivedKey(b) ?? b.copiedShortcutEvent;
    const event = saved && resolveArchivedShortcut(saved);
    if (event && 'chord' in event) occupied.add(positionId(event.chord));
  }
  for (const [i, b] of members.entries()) {
    const name = b.name.trim();
    const label = b.nativeOrigin?.role === 'label';
    const group = b.nativeOrigin?.secondaryName;
    if (
      label &&
      (!group?.trim() ||
        containsUnresolvedTeamPlaceholder(group) ||
        ['__proto__', 'constructor', 'prototype'].includes(group))
    )
      return { reason: '明示されたラベルグループが必要です。' };
    if (
      !name ||
      (!label && names.has(name)) ||
      containsUnresolvedTeamPlaceholder(name)
    )
      return { reason: '重複しない固定のコード名が必要です。' };
    if (!label) names.add(name);
    const origin = b.nativeOrigin;
    const timing = label
      ? {}
      : nativeRecordingTiming(origin?.sourceTiming, draft);
    if (!timing || timing.recordingMode)
      return {
        reason: '開始前時間を読み取れる手動終了コードのみ追加できます。',
      };
    const saved = archivedKey(b);
    const event = saved && resolveArchivedShortcut(saved);
    if (
      origin?.shortcutReadStatus === 'unreadable' ||
      (event && !('chord' in event))
    )
      return { reason: 'キー割当を読み取れません。' };
    if (event) {
      const { code, shiftKey, metaKey, ctrlKey, altKey } = event.chord;
      if (
        !shiftKey &&
        !metaKey &&
        !ctrlKey &&
        !altKey &&
        /^(Space|Arrow(Left|Right|Up|Down))$/.test(code)
      )
        return { reason: '再生・移動に使うキーはコピーできません。' };
      const position = positionId(event.chord);
      if (occupied.has(position))
        return { reason: '別のボタンとキーが重複しています。' };
      occupied.add(position);
    }
    controls.push({
      name: label ? group + ' / ' + name : name,
      key: event?.label ?? '未割当',
      lead: timing.leadTimeSeconds,
    });
    copies.push({
      id: ids[i],
      ...(label && group
        ? {
            type: 'label' as const,
            name: group,
            labelValue: name,
            ...(mode === 'label-after'
              ? {}
              : { labelTargetMode: 'linked' as const }),
          }
        : { type: 'action' as const, name }),
      x: 8 + i * 152,
      y,
      width: 144,
      height: 32,
      ...(saved ? { copiedShortcutEvent: { ...saved } } : {}),
      ...(timing.leadTimeSeconds !== undefined
        ? { leadTimeSeconds: timing.leadTimeSeconds }
        : {}),
    });
  }
  const bindings = resolveCodeWindowKeys(
    [...layout.buttons, ...copies],
    workspaceKeys,
  );
  const conflict = bindings.issues.find((issue) => ids.includes(issue.id));
  if (conflict) return { reason: conflict.message };
  const next: CodeWindowLayout = {
    ...layout,
    canvasWidth,
    canvasHeight,
    buttons: [...layout.buttons, ...copies],
    buttonLinks: [
      ...links,
      {
        id: ids[2],
        type,
        fromButtonId: ids[0],
        toButtonId: ids[1],
      },
    ],
  };
  if (!isCodeWindowFilePayload(createCodeWindowFilePayload(next)))
    return { reason: '現在の作業ファイルにこの組を追加できません。' };
  const otherLinks = draft.links.filter(
    (l) =>
      l !== edge &&
      [l.from, l.to].some((ref) => ref === edge.from || ref === edge.to),
  ).length;
  return { layout: next, controls, otherLinks };
}
