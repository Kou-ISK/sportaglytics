import { readStateTerm } from '../../../../../shared/codeWindowScript/stateReferences';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import type { ResolvedButtonScript } from '../../../../../shared/codeWindowScript/resolveNames';

// Explanation only. Neither a STATE read nor the position of an endpoint
// tells us a link's effect. Never feed these matches back into evaluation.
export function linkedStateNotices(
  source: CodeWindowLayout,
  statuses: ReadonlyMap<string, ResolvedButtonScript>,
): ReadonlyMap<string, string> {
  const notices = new Map<string, string>();
  if (!source.nativeDraft?.links.length) return notices;
  const endpoints = new Set(
    source.nativeDraft.links.flatMap((l) => [l.from, l.to]),
  );
  const unique = new Map<string, boolean>();
  for (const button of source.buttons) {
    const id = button.scriptIdentifier;
    if (!id) continue;
    unique.set(
      id,
      !unique.has(id) &&
        button.type === 'native' &&
        button.nativeOrigin?.role === 'code' &&
        endpoints.has(button.nativeOrigin.ref),
    );
  }
  const aliases = new Map<string, never>();
  for (const button of source.buttons) {
    const script = button.scriptSource;
    if (
      button.type !== 'native' ||
      statuses.get(button.id)?.status !== 'blocked' ||
      !script ||
      script.length > 16_384
    )
      continue;
    const lines = script.split(/\r\n|\n|\r/);
    if (lines.length > 128) continue;
    const indices: number[] = [];
    lines.forEach((line, i) => {
      const condition = /^\s*if\s*\((.*)\)\s*$/i.exec(line);
      if (!condition) return;
      const parsed = readStateTerm(condition[1], aliases);
      if (
        parsed?.operator === ',' &&
        parsed.term.by === 'id' &&
        unique.get(parsed.term.key)
      )
        indices.push(i + 1);
    });
    if (indices.length) {
      const shown =
        indices.slice(0, 6).join('、') + (indices.length > 6 ? '…' : '');
      notices.set(
        button.id,
        shown +
          '行目の STATE は純正リンク付きのコードを参照しています。リンク動作が未確認のため、記録状態を判定できません。',
      );
    }
  }
  return notices;
}
