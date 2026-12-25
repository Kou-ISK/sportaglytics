import { archivedKey } from '../../../types/settings/workingShortcut';
import { resolveArchivedShortcut } from '../../../types/settings/archivedRecordingShortcut';
import { recordingKeyForShortcut } from '../../../types/settings/nativeShortcut';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../types/settings/coreTypes';
import {
  describeScriptBlock,
  resolveScriptedLayout,
} from '../components/Controls/domain/scriptedLayout';

type Preview =
  | {
      ok: true;
      layout: CodeWindowLayout;
      recordingName: string;
      labelValue?: string;
      copiedRecordingKey?: string;
      shortcutIssue?: string;
    }
  | { ok: false; reason: string };

/** Explicit opt-in: create a distinct local recording tool. Never convert the
 * archive button, transfer its identifier or activate native behavior. */
export function previewLocalRecordingCopy(
  layout: CodeWindowLayout,
  sourceId: string,
  newId: string,
  target: 'action' | 'label' = 'action',
): Preview {
  const source = layout.buttons.find((b) => b.id === sourceId);
  if (!layout.nativeDraft || source?.type !== 'native' || !source.nativeOrigin)
    return { ok: false, reason: '取り込んだボタンを選んでください。' };
  if (target === 'label' && source.nativeOrigin.role !== 'label')
    return { ok: false, reason: 'Sportscodeのラベルボタンを選んでください。' };
  const sourceGroup = source.nativeOrigin.secondaryName;
  if (target === 'label' && !sourceGroup?.trim())
    return { ok: false, reason: '元ファイルにラベルグループ名がありません。' };
  if (!source.name.trim())
    return { ok: false, reason: '先に元ボタンの名前を入力してください。' };
  if (!newId || layout.buttons.some((b) => b.id === newId))
    return { ok: false, reason: '録画ボタンのIDが重複しています。' };

  // Match the native import's button limit; mixed drafts remain bounded too.
  if (layout.buttons.length >= 2048)
    return { ok: false, reason: 'ボタン数の上限（2,048個）に達しています。' };
  // A separate, reachable position; never obscure or move the imported buttons.
  const y =
    layout.buttons.reduce((bottom, b) => Math.max(bottom, b.y + b.height), 0) +
    8;
  if (
    ![layout.canvasWidth, layout.canvasHeight, y + 40].every(
      (n) => Number.isFinite(n) && n >= 0 && n <= 65536,
    )
  )
    return { ok: false, reason: 'キャンバスの範囲内に追加できません。' };
  const sameRole =
    source.nativeOrigin.role === (target === 'action' ? 'code' : 'label');
  const copiedRecordingKey = sameRole
    ? recordingKeyForShortcut(archivedKey(source))
    : undefined;
  const shortcut = sameRole ? archivedKey(source) : undefined;
  const resolution = shortcut && resolveArchivedShortcut(shortcut);
  const button: CodeWindowButton = {
    ...(!copiedRecordingKey && shortcut ? { copiedShortcutEvent: { ...shortcut } } : {}),
    ...(copiedRecordingKey ? { copiedRecordingKey } : {}),
    id: newId,
    type: target,
    name: target === 'label' ? (sourceGroup ?? '') : source.name,
    ...(target === 'label' ? { labelValue: source.name } : {}),
    x: 8,
    y,
    width: 144,
    height: 32,
    ...(source.scriptSource?.trim()
      ? { scriptSource: source.scriptSource }
      : {}),
  };
  const next = {
    ...layout,
    canvasWidth: Math.max(layout.canvasWidth, button.x + button.width + 8),
    canvasHeight: Math.max(layout.canvasHeight, y + button.height + 8),
    buttons: [...layout.buttons, button],
  };
  const projection = resolveScriptedLayout(next);
  if (projection.unavailable.has(newId))
    return { ok: false, reason: describeScriptBlock(projection, newId) };
  const projected = projection.layout?.buttons.find((b) => b.id === newId);
  if (!projected?.name.trim()) return { ok: false, reason: '録画名が空です。' };
  if (target === 'label' && !projected.labelValue?.trim())
    return { ok: false, reason: 'ラベル値が空です。' };
  return {
    ok: true,
    layout: next,
    recordingName: projected.name,
    copiedRecordingKey: resolution && 'label' in resolution ? resolution.label : undefined,
    shortcutIssue: resolution && 'reason' in resolution ? resolution.reason : undefined,
    ...(target === 'label' ? { labelValue: projected.labelValue } : {}),
  };
}
