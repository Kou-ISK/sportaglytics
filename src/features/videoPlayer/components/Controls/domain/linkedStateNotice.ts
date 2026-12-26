import {
  stateIndex,
  readStateDeclaration,
  readStateTerm,
  type StateReference,
} from '../../../../../shared/codeWindowScript/stateReferences';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import type { ResolvedButtonScript } from '../../../../../shared/codeWindowScript/resolveNames';

// Explanation only. Neither a STATE read nor the position of an endpoint
// tells us a link's effect. Never feed these matches back into evaluation.
interface StateRead {
  line: number;
  targetId: string;
}

export function linkedStateReads(
  source: CodeWindowLayout,
  statuses: ReadonlyMap<string, ResolvedButtonScript>,
): ReadonlyMap<string, readonly StateRead[]> {
  const notices = new Map<string, StateRead[]>();
  if (!source.nativeDraft?.links.length) return notices;
  const endpoints = new Set(
    source.nativeDraft.links.flatMap((l) => [l.from, l.to]),
  );
  const index = stateIndex(source.buttons);
  const ids = new Set<string>();
  const collisions = new Set<string>();
  for (const button of source.buttons) {
    if (ids.has(button.id)) collisions.add(button.id);
    ids.add(button.id);
  }
  for (const button of source.buttons) {
    if (collisions.has(button.id)) continue;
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
    const reads: StateRead[] = [];
    const aliases = new Map<string, StateReference>();
    const assigned = new Set<string>();
    lines.forEach((line, i) => {
      const assignment = /^\s*\$([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
      if (assignment) {
        const variable = assignment[1];
        const state = readStateDeclaration(line);
        if (state && !assigned.has(variable))
          aliases.set(variable, state.reference);
        else aliases.delete(variable);
        assigned.add(variable);
        return;
      }
      const condition = /^\s*if\s*\((.*)\)\s*$/i.exec(line);
      if (!condition) return;
      let rest = condition[1];
      const targets = new Set<string>();
      for (let n = 0; n < 32; n++) {
        const term = readStateTerm(rest, aliases, undefined, true);
        if (!term) return;
        const target = index[term.term.by].get(term.term.key);
        if (target?.type === 'native' && target.nativeOrigin?.role === 'code' &&
            endpoints.has(target.nativeOrigin.ref) && !collisions.has(target.id))
          targets.add(target.id);
        if (term.operator === ',') {
          for (const targetId of targets) reads.push({ line: i + 1, targetId });
          return;
        }
        rest = term.rest;
      }
    });
    if (reads.length) notices.set(button.id, reads);
  }
  return notices;
}

export function linkedStateNotices(
  source: CodeWindowLayout,
  statuses: ReadonlyMap<string, ResolvedButtonScript>,
): ReadonlyMap<string, string> {
  const notices = new Map<string, string>();
  for (const [buttonId, reads] of linkedStateReads(source, statuses)) {
    const indices = [...new Set(reads.map((r) => r.line))];
    if (indices.length) {
      const shown =
        indices.slice(0, 6).join('、') + (indices.length > 6 ? '…' : '');
      notices.set(
        buttonId,
        shown +
          '行目の STATE は純正リンク付きのコードを参照しています。リンク動作が未確認のため、記録状態を判定できません。',
      );
    }
  }
  return notices;
}
