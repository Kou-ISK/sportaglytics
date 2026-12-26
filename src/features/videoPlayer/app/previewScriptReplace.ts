import type { BatchRenameChange } from '../../../shared/codeWindowScript/batchRename';
import { inspectNativeLinks } from '../../../shared/codeWindowScript/nativeLinkEvidence';
import { rewriteButtonText } from '../../../shared/codeWindowScript/rewriteButtonText';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';
import { previewNameChanges } from './previewBatchRename';

const fail = (error: string) => ({ ok: false as const, error });

// Work only on a native working document. An ID is authored text, never
// the editor UUID, Cocoa object ref, hotkey, link endpoint or tracking ID.
export function previewScriptReplace(
  layout: CodeWindowLayout,
  field: 'identifier' | 'script',
  needle: string,
  replacement: string,
  one?: string,
): ReturnType<typeof previewNameChanges> {
  if (
    !layout.nativeDraft ||
    layout.nativeDraft.isReadOnly ||
    !needle.trim() ||
    needle === replacement ||
    replacement.length > 4096 ||
    /["'\\\x00-\x1f\u2028\u2029]/.test(needle + replacement)
  )
    return fail(
      '取り込んだ文書で、引用符・改行・バックスラッシュを含まない文字を指定してください。',
    );

  const ids = new Map<string, string>();
  const destinations = new Set<string>();
  const buttons = layout.buttons;
  const seen = new Set<string>();
  const declared = new Set<string>();
  for (const b of buttons) {
    if (!b.id || seen.has(b.id)) return fail('ボタンを一意に特定できません。');
    seen.add(b.id);
    const id = b.scriptIdentifier;
    if (!id || field !== 'identifier') continue;
    if (declared.has(id)) return fail('ボタンIDが重複しています。');
    declared.add(id);
    if ((one !== undefined && one !== b.id) || !id.includes(needle)) continue;
    if (id.length > 128 || replacement.length > 128)
      return fail('置換するIDは128文字以内にしてください。');
    const next = id.split(needle).join(replacement);
    if (![id, next].every((v) => /^[a-z0-9_]{1,128}$/i.test(v)))
      return fail('IDの置換は英数字とアンダースコアに対応しています。');
    if (destinations.has(next)) return fail('置換後のボタンIDが重複します。');
    ids.set(id, next);
    destinations.add(next);
  }
  for (const id of destinations)
    if (declared.has(id))
      return fail('置換先のボタンIDはすでに使われています。');
  if (field === 'identifier' && !ids.size) return fail('対象がありません。');

  const { blockedRefs } = inspectNativeLinks(layout);
  const linked = new Set(
    layout.buttonLinks?.flatMap((l) => [l.fromButtonId, l.toButtonId]),
  );
  const changes: BatchRenameChange[] = [];
  const updated = [...buttons];
  for (const [i, b] of buttons.entries()) {
    const prior = b.scriptSource;
    const id = b.scriptIdentifier;
    const newId = id ? ids.get(id) : undefined;
    let source = prior;
    const label = b.type === 'native' && b.nativeOrigin?.role === 'label';
    if (prior && field === 'identifier') {
      if (/\$button_id\b|\bcode\s+id\b/i.test(prior))
        return fail(
          'ボタンIDを値として読む命令があります。個別に確認してください。',
        );
      source =
        rewriteButtonText(
          prior,
          { kind: 'reference', ids, destinations },
          label,
        ) ?? undefined;
    } else if (prior?.includes(needle) && (one === undefined || b.id === one)) {
      source =
        rewriteButtonText(
          prior,
          { kind: 'literal', needle, replacement },
          label,
        ) ?? undefined;
    }
    if (prior && !source)
      return fail(
        i +
          1 +
          ' 番の命令または参照先を安全に置換できません。Inspector で確認してください。',
      );
    if (!newId && source === prior) continue;
    if (
      b.type !== 'native' ||
      !b.nativeOrigin ||
      b.nativeOrigin.role === 'unsupported' ||
      blockedRefs.has(b.nativeOrigin.ref) ||
      linked.has(b.id)
    )
      return fail(i + 1 + ' 番のリンクまたはボタンの種類を確認できません。');
    updated[i] = {
      ...b,
      ...(newId && { scriptIdentifier: newId }),
      ...(source && { scriptSource: source }),
    };
    const description = (key?: string, script?: string) =>
      [newId && '#' + key, source !== prior && script]
        .filter(Boolean)
        .join('\n');
    changes.push({
      id: b.id,
      identifier: id || String(i + 1),
      before: description(id, prior),
      after: description(newId, source),
    });
  }
  if (!changes.length) return fail('対象がありません。');
  return previewNameChanges(
    layout,
    { ...layout, buttons: updated },
    changes,
    true,
  );
}
