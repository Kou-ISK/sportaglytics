import type {
  InstanceCount,
  LabelCondition,
  TimeCondition,
} from './instanceCount';

export type CountNames = {
  row: ReadonlyMap<string, string>;
  label: ReadonlyMap<string, string>;
};

/** One nonrecursive selection. Quoted text is a single opaque token, even
 * when it contains operators. Fail closed on trailing text or broken quotes. */
export function parseSelection(
  source: string,
  names?: CountNames,
  alias?: { name: string; row: string },
): InstanceCount | undefined {
  return readSelection(source, names, alias, false);
}

// COUNT supports the GROUP examples. Do not broaden the grammars of
// duration, LIMIT or paired movie commands that also call parseSelection.
export function parseCountSelection(
  source: string,
  names?: CountNames,
): InstanceCount | undefined {
  return readSelection(source, names, undefined, true);
}

function readSelection(
  source: string,
  names: CountNames | undefined,
  alias: { name: string; row: string } | undefined,
  allowGroup: boolean,
): InstanceCount | undefined {
  const tokens: string[] = [];
  const lexer =
    /[ \t]+|#?"[^"\\\x00-\x1f]*"|#?'[^'\\\x00-\x1f]*'|\$[A-Za-z][A-Za-z0-9_]*|[A-Za-z]+|\d+(?:\.\d+)?|>=|<=|!=|[=><()]/y;
  while (lexer.lastIndex < source.length) {
    const token = lexer.exec(source)?.[0];
    if (!token || tokens.length > 48) return;
    if (token.trim()) tokens.push(token);
  }
  let i = 0;
  const eat = (word: string): boolean => {
    if (tokens[i]?.toUpperCase() !== word) return false;
    i++;
    return true;
  };
  const name = (role: keyof CountNames | 'literal'): string | undefined => {
    const token = tokens[i++];
    if (!token) return;
    if (token[0] === '#') {
      if (role === 'literal') return;
      const id = token.slice(2, -1);
      if (/^[A-Za-z0-9_]+$/.test(id)) return names?.[role].get(id);
      return;
    }
    if (token[0] !== '"' && token[0] !== "'") return;
    const value = token.slice(1, -1);
    if (value.trim() && value.length <= 4096) return value;
  };
  let labels: LabelCondition | undefined;
  if (!eat('INSTANCES')) {
    const left = name('label');
    if (!left) return;
    if (eat('AND') || eat('OR')) {
      const operator =
        tokens[i - 1].toUpperCase() === 'OR'
          ? 'or'
          : eat('NOT')
            ? 'and not'
            : 'and';
      const right = name('label');
      if (!right) return;
      labels = { left, operator, right };
    } else labels = { left };
  }
  let result: InstanceCount = { kind: 'all' };
  const times: TimeCondition[] = [];
  let usedAlias = false;
  if (eat('WHERE')) {
    if (allowGroup && eat('GROUP')) {
      if (labels?.operator || tokens[0].startsWith('#')) return;
      const absent = eat('!=');
      // Only the label-specific negative example unambiguously says
      // the group must be absent from the whole instance.
      if (absent ? !labels : !eat('=')) return;
      const group = name('literal');
      if (!group) return;
      if (eat('AND')) {
        if (!eat('ROW') || !eat('=')) return;
        const row = name('literal');
        if (!row) return;
        result = { kind: 'row', row };
      }
      if (i !== tokens.length) return;
      return { ...result, labels, group: { name: group, absent } };
    }
    do {
      if (eat('ROW')) {
        if (result.kind !== 'all') return;
        const exclude = eat('!=');
        if (!exclude && !eat('=')) return;
        if (eat('(')) {
          if (exclude || !eat('$THIS_BUTTON') || !eat(')')) return;
          result = { kind: 'self' };
        } else {
          let row;
          if (alias && tokens[i] === alias.name) {
            row = alias.row;
            usedAlias = true;
            i++;
          } else row = name('row');
          if (!row) return;
          result = { kind: 'row', row, ...(exclude ? { exclude: true } : {}) };
        }
      } else {
        const field = eat('START')
          ? 'startTime'
          : eat('END')
            ? 'endTime'
            : undefined;
        if (!field || !eat('TIME') || times.length >= 4) return;
        const comparison = tokens[i++];
        if (
          comparison !== '<' &&
          comparison !== '<=' &&
          comparison !== '>' &&
          comparison !== '>=' &&
          comparison !== '='
        )
          return;
        const value = tokens[i++];
        if (!/^\d+(?:\.\d+)?$/.test(value) || !Number.isFinite(Number(value)))
          return;
        times.push({ field, comparison, seconds: Number(value) });
      }
    } while (eat('AND'));
  }
  if (i !== tokens.length || (alias && !usedAlias)) return;
  if (times.length) result.times = times;
  if (labels) result.labels = labels;
  return result;
}
