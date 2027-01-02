import type { CodeWindowLayout } from '../../../../../../types/settings/coreTypes';
import type { NativeLinkEvidence } from '../../../../../../shared/codeWindowScript/nativeLinkEvidence';
import {
  validWorkingLinks,
  type WorkingChoice,
} from '../../../../../../types/settings/workingLinks';
import type { Edge } from './session';

// Carry the original directed edge even while disabled. Only the existing
// verified reader can classify it. Never derive an operation from a JSON kind.
export function workingGraph(
  layout: CodeWindowLayout,
  rows: NativeLinkEvidence[],
  original: Edge[],
  read: () => (id: string) => { kind: string } | undefined,
) {
  const choices = new Map<number, WorkingChoice>();
  const draft = layout.nativeDraft;
  const profile = draft?.archiveProfile;
  const grouped =
    profile?.payload === 'zlib' && profile.documentVersion === undefined;
  const editable =
    draft?.isReadOnly === false &&
    (grouped ||
      (profile?.payload === 'raw' && profile.documentVersion === '1.0.1')) &&
    !draft.omittedLinkFields.length &&
    draft.omittedScriptFields.every((k) => k === 'script_regular_expression') &&
    profile.issues.every((i) => i === 'field' || i === 'envelope') &&
    !layout.buttonLinks?.length &&
    rows.length === original.length &&
    rows.every((r) => !r.issues.length && [0, 1, 2].includes(r.link.kind)) &&
    layout.buttons.every(
      (b) =>
        b.type === 'native' &&
        (b.nativeOrigin?.role === 'code' || b.nativeOrigin?.role === 'label') &&
        b.nativeOrigin.actionTypeRaw === 0 &&
        b.nativeOrigin.scriptRegularExpression === false &&
        (b.scriptSource === undefined || b.scriptSource === ''),
    );
  if (editable) {
    // A reverse record, a group reset/scope, or a missing participant may
    // be necessary to the original interpretation. Keep its component intact.
    const blocked = new Set<string>();
    const adjacent = new Map<string, Set<string>>();
    const pairs = new Set<string>();
    const connect = (a: string, b: string) => {
      const group = adjacent.get(a) ?? new Set<string>();
      group.add(b);
      adjacent.set(a, group);
    };
    const lookup = read();
    for (const [i, { from, to, kind }] of original.entries()) {
      const row = rows[i];
      const a = lookup(from)?.kind,
        b = lookup(to)?.kind;
      const pair = JSON.stringify([from, to].sort());
      connect(from, to);
      connect(to, from);
      if (
        row.from?.id !== from ||
        row.to?.id !== to ||
        pairs.has(pair) ||
        (a !== 'code' && a !== 'label') ||
        (b !== 'code' && b !== 'label') ||
        (grouped && (a !== 'code' || b !== 'code')) ||
        (kind !== 'exclusive' && kind !== 'on' && kind !== 'off')
      )
        blocked.add(from);
      pairs.add(pair);
    }
    for (const id of blocked)
      for (const peer of adjacent.get(id) ?? []) blocked.add(peer);
    for (const [i, { from, to, kind }] of original.entries()) {
      if (
        blocked.has(from) ||
        (kind !== 'exclusive' && kind !== 'on' && kind !== 'off')
      )
        continue;
      const options: WorkingChoice['options'] =
        lookup(to)?.kind === 'label'
          ? ['on', 'disabled']
          : lookup(from)?.kind === 'label'
            ? ['on', 'off', 'disabled']
            : ['on', 'off', 'exclusive', 'disabled'];
      if (options.includes(kind))
        choices.set(rows[i].link.ref, { original: kind, options });
    }
  }
  const changes = layout.workingLinks;
  if (changes === undefined) return { choices, edges: original };
  if (!validWorkingLinks(layout)) throw Error('invalid-working-links');
  const byRef = new Map(changes.map((change) => [change.ref, change.effect]));
  for (const change of changes) {
    const choice = choices.get(change.ref);
    if (
      !choice?.options.includes(change.effect) ||
      choice.original === change.effect
    )
      throw Error('ineligible-working-link');
  }
  const edges = original.flatMap((edge, i): Edge[] => {
    const effect = byRef.get(rows[i].link.ref);
    if (effect === 'disabled') return [];
    return effect ? [{ ...edge, kind: effect }] : [edge];
  });
  return { choices, edges };
}
