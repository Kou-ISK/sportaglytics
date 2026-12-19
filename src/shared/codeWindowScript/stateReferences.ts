/** A name is never an ID fallback. Keep the namespace even after resolving a
 * read-only STATE variable. Aliases describe reads from this evaluation's
 * document snapshot; no numeric/string conversion or mutable script state. */
export type StateReference = { by: 'id' | 'name'; key: string };

function readReference(source: string) {
  const match = /^\s*button(?:\s*(#)\s*|\s+)(?:"([^"]+)"|'([^']+)')\s+state\b/i.exec(source);
  if (!match) return;
  const key = match[2] ?? match[3];
  if (!key.trim()) return;
  const reference: StateReference = { by: match[1] ? 'id' : 'name', key };
  return { reference, rest: source.slice(match[0].length) };
}

export function readStateDeclaration(source: string) {
  const prefix = /^\s*\$([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(source);
  if (!prefix) return;
  const state = readReference(source.slice(prefix[0].length));
  if (!state || state.rest.trim()) return;
  return { variable: prefix[1], reference: state.reference };
}

export function readStateTerm(source: string, aliases: ReadonlyMap<string, StateReference>) {
  const alias = /^\s*\$([A-Za-z_][A-Za-z0-9_]*)/.exec(source);
  const direct = alias ? undefined : readReference(source);
  const reference = alias ? aliases.get(alias[1]) : direct?.reference;
  const rest = alias ? source.slice(alias[0].length) : direct?.rest;
  if (!reference || !rest) return;
  const comparison = /^\s*=\s*([01])\s*(or\b|and\b|,)/i.exec(rest);
  if (!comparison) return;
  return {
    variable: alias?.[1],
    term: { ...reference, recording: comparison[1] === '1' },
    operator: comparison[2].toLowerCase(),
    rest: rest.slice(comparison[0].length),
  };
}
