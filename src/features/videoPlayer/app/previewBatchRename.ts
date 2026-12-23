import { readsAuthoredName } from '../../../shared/codeWindowScript/stateReferences';
import {
  planBatchRename,
  type BatchRenameChange,
  type BatchRenameTable,
} from '../../../shared/codeWindowScript/batchRename';
import { inspectNativeLinks } from '../../../shared/codeWindowScript/nativeLinkEvidence';
import {
  compileCodeWindowTextProgram,
  compileNativeCodeTitle,
} from '../../../shared/codeWindowScript/textProgram';
import {
  isNativeButtonOrigin,
  isNativeDraft,
} from '../../../types/settings/nativeDraft';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../types/settings/coreTypes';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';

type Preview =
  | { ok: false; error: string }
  | {
      ok: true;
      next: CodeWindowLayout;
      changes: readonly BatchRenameChange[];
      recordings: { id: string; before: string; after: string }[];
    };

/** A draft is writable, its archived fields are not. CSV keys are always
 * authored identifiers, never object refs, displayed names or row names. */
export function nativeRenameTargets(
  layout: CodeWindowLayout,
  requireIdentifier = true,
): Set<string> {
  const ids = new Set<string>();
  if (!isNativeDraft(layout.nativeDraft)) return ids;
  const { blockedRefs } = inspectNativeLinks(layout);
  const linked = new Set(
    layout.buttonLinks?.flatMap((l) => [l.fromButtonId, l.toButtonId]),
  );
  for (const button of layout.buttons) {
    const origin = button.nativeOrigin;
    if (
      button.type === 'native' &&
      (!requireIdentifier || button.scriptIdentifier?.trim()) &&
      !button.scriptSource?.trim() &&
      !linked.has(button.id) &&
      isNativeButtonOrigin(origin) &&
      origin.role !== 'unsupported' &&
      !blockedRefs.has(origin.ref)
    )
      ids.add(button.id);
  }
  return ids;
}

// A literal STATE or CODE operand can silently start reading a different button
// when two names are swapped, even if both projections are valid.
function readsChangedName(
  button: CodeWindowButton,
  names: Set<string>,
): boolean {
  if (!button.scriptSource) return false;
  if (readsAuthoredName(button.scriptSource, names)) return true;
  const program =
    button.nativeOrigin?.role === 'code'
      ? compileNativeCodeTitle(button.scriptSource)
      : compileCodeWindowTextProgram(
          button.scriptSource,
          button.type === 'native' ? 'native' : button.type === 'label',
        );
  return (
    program.ok &&
    program.value.some((statement) =>
      statement.when?.terms.some(
        (term) => term.by === 'name' && names.has(term.key),
      ),
    )
  );
}

function automaticTitles(
  projection: ReturnType<typeof resolveRecordingLayout>,
  button: CodeWindowButton,
): string | undefined {
  const state = projection.statuses.get(button.id);
  if (state?.status !== 'resolved') return;
  return state.effects.activationRules
    ?.map(({ label, requires }) => {
      const value = label.group ? label.group + ' / ' + label.name : label.name;
      const guard =
        requires
          ?.map(
            (ref) =>
              (ref.byName ? '（' : '（#') +
              ref.identifier +
              (ref.recording ? ' 記録中）' : ' 停止中）'),
          )
          .join('') ?? '';
      return '自動ラベル「' + button.name + ' → ' + value + '」' + guard;
    })
    .join('、');
}

function recordingTitle(b: CodeWindowButton): string {
  if (b.type === 'label')
    return 'ラベル「' + (b.name ? b.name + ' / ' : '') + b.labelValue + '」';
  return 'コード「' + b.name + '」';
}

export function previewBatchRename(
  layout: CodeWindowLayout,
  table: BatchRenameTable,
  preset: number,
): Preview {
  const plan = planBatchRename(
    table,
    preset,
    layout.buttons,
    nativeRenameTargets(layout),
  );
  if (!plan.ok) return plan;
  const edits = new Map(plan.value.map((c) => [c.id, c.after]));
  const next = {
    ...layout,
    buttons: layout.buttons.map((b) =>
      edits.has(b.id) ? { ...b, name: edits.get(b.id)! } : b,
    ),
  };
  return previewNameChanges(layout, next, plan.value);
}

export const hasLocalAlias = (text: string): boolean =>
  /^Team[12]\s+/.test(text) || text.includes('${');

export function previewNameChanges(
  layout: CodeWindowLayout,
  next: CodeWindowLayout,
  changes: readonly BatchRenameChange[],
  checkLocal = false,
): Preview {
  const edits = new Set(changes.map((c) => c.id));
  const result: Extract<Preview, { ok: true }> = {
    ok: true,
    next,
    changes,
    recordings: [],
  };
  if ((!layout.nativeDraft && !checkLocal) || !edits.size) return result;
  const names = new Set(changes.flatMap((c) => [c.before, c.after]));
  if (layout.buttons.some((b) => readsChangedName(b, names)))
    return {
      ok: false,
      error:
        'STATE または CODE が変更対象の名前を直接参照しています。参照先を確認してください。',
    };
  const before = resolveRecordingLayout(layout);
  const after = resolveRecordingLayout(next);
  for (const [i, b] of layout.buttons.entries()) {
    // Reporting-only button IDs are unavailable for recording even when
    // their query is valid. Protect those consumers independently.
    if (
      (['reportOnly', 'metrics', 'slices', 'filters'] as const).some((key) => {
        return (
          Boolean(before[key]?.has(b.id)) !== Boolean(after[key]?.has(b.id))
        );
      })
    )
      return {
        ok: false,
        error: `${i + 1} 番の Report の参照が変わります。固定名を確認してください。`,
      };
    if (
      before.unavailable.has(b.id) !== after.unavailable.has(b.id) ||
      before.waiting.has(b.id) !== after.waiting.has(b.id)
    )
      return {
        ok: false,
        error: `${i + 1} 番のボタンの使用可否が変わります。参照と記録条件を確認してください。`,
      };
    // Inactive captions are display data. They remain unavailable to input.
    // Never treat an unmapped native role as an Inactive button.
    if (
      checkLocal &&
      b.type === 'inactive' &&
      !b.nativeOrigin &&
      !b.scriptSource &&
      !b.hotkey &&
      !b.copiedRecordingKey &&
      !b.copiedShortcutEvent &&
      before.unavailable.has(b.id) &&
      after.unavailable.has(b.id) &&
      next.buttons[i].type === 'inactive' &&
      next.buttons[i].id === b.id
    )
      continue;
    if (after.unavailable.has(b.id)) {
      if (edits.has(b.id) && (checkLocal || b.type === 'native'))
        return {
          ok: false,
          error: `「${b.scriptIdentifier || b.name}」は記録設定を確認できないため変更できません。`,
        };
      continue;
    }
    const original = before.layout?.buttons[i];
    const updated = after.layout?.buttons[i];
    if (!original || !updated || updated.type === 'native') continue;
    // A literal anchor can create a template prefix only after another
    // button concatenates its ID value with a suffix.
    if (
      checkLocal &&
      !b.nativeOrigin &&
      original.name !== updated.name &&
      [original.name, updated.name].some(hasLocalAlias)
    )
      return {
        ok: false,
        error: '参照結果にチーム名の置換を含むため個別に確認してください。',
      };
    const previousLabels = automaticTitles(before, original);
    const nextLabels = automaticTitles(after, updated);
    if (previousLabels && nextLabels && previousLabels !== nextLabels)
      result.recordings.push({
        id: b.id,
        before: previousLabels,
        after: nextLabels,
      });
    else if (
      original.name !== updated.name ||
      original.labelValue !== updated.labelValue
    )
      result.recordings.push({
        id: b.id,
        before: recordingTitle(original),
        after: recordingTitle(updated),
      });
  }
  return result;
}
