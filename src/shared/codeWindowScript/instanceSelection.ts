import type {
  InstanceCount,
  LabelCondition,
  TimeCondition,
} from './instanceCount';

export type CountNames = {
  row: ReadonlyMap<string, string>;
  label: ReadonlyMap<string, string>;
  aliasIds?: ReadonlySet<string>;
};

// Hudl Glossary HH:MM:SS, example 1. Interpret the literal only in
// comparison operands. Form one decimal number to preserve equality at
// fractional boundaries (e.g. 00:01:02.45 and 62.45).
function comparisonSeconds(value: string | undefined) {
  if (!value) return;
  if (/^\d+(?:\.\d+)?$/.test(value)) {
    const seconds = Number(value);
    return Number.isFinite(seconds) ? seconds : undefined;
  }
  const clock = /^(\d{2}):([0-5]\d):([0-5]\d)(\.\d+)?$/.exec(value);
  if (!clock) return;
  const whole =
    Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]);
  return Number(String(whole) + (clock[4] ?? ''));
}

/** One nonrecursive selection. Quoted text is a single opaque token, even
 * when it contains operators. Fail closed on trailing text or broken quotes. */
export function parseSelection(
  source: string,
  names?: CountNames,
  aliases?: ReadonlyMap<string, string>,
): InstanceCount | undefined {
  return readSelection(source, names, false, aliases);
}

// COUNT supports the GROUP examples. Do not broaden the grammars of
// duration, LIMIT or paired movie commands that also call parseSelection.
export function parseCountSelection(
  source: string,
  names?: CountNames,
  aliases?: ReadonlyMap<string, string>,
  sets = true,
  ordered = false,
): InstanceCount | undefined {
  return readSelection(source, names, true, aliases, sets, ordered);
}

function readSelection(
  source: string,
  names: CountNames | undefined,
  allowGroup: boolean,
  aliases?: ReadonlyMap<string, string>,
  sets = false,
  ordered = false,
): InstanceCount | undefined {
  const tokens: string[] = [];
  const lexer =
    /[ \t]+|#?"[^"\\\x00-\x1f]*"|#?'[^'\\\x00-\x1f]*'|\$[A-Za-z][A-Za-z0-9_]*|[A-Za-z]+|\d{2}:\d{2}:\d{2}(?:\.\d+)?|\d+(?:\.\d+)?|>=|<=|!=|[=><()]/y;
  while (lexer.lastIndex < source.length) {
    const token = lexer.exec(source)?.[0];
    if (!token || tokens.length > 48) return;
    if (token.trim()) tokens.push(token);
  }
  const used = new Set<string>();
  let i = 0;
  const eat = (word: string): boolean => {
    if (tokens[i]?.toUpperCase() !== word) return false;
    i++;
    return true;
  };
  const name = (role: 'row' | 'label' | 'literal'): string | undefined => {
    const token = tokens[i++];
    if (!token) return;
    if (token[0] === '$' && role !== 'literal') {
      const id = aliases?.get(token);
      if (!id || (names?.aliasIds && !names.aliasIds.has(id))) return;
      used.add(token);
      return names?.[role].get(id);
    }
    if (token[0] === '#') {
      if (role === 'literal') return;
      const id = token.slice(2, -1);
      if (aliases?.size && names?.aliasIds && !names.aliasIds.has(id)) return;
      if (/^[A-Za-z0-9_]+$/.test(id)) return names?.[role].get(id);
      return;
    }
    if (token[0] !== '"' && token[0] !== "'") return;
    const value = token.slice(1, -1);
    if (value.trim() && value.length <= 4096) return value;
  };
  let labels: LabelCondition | undefined;
  if (sets && eat('NOT')) {
    // Hudl NOT, example 1: complement of one quoted label over instances.
    // It isn't a boolean operator on a Code's live recording state.
    const left = name('literal');
    if (!left) return;
    labels = { left, operator: 'not' };
  } else if (!eat('INSTANCES')) {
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
      const more: string[] = [];
      if (sets) {
        // No assumed precedence or grouping. New chains use literals only.
        while (eat(operator === 'and not' ? 'AND' : operator.toUpperCase())) {
          if (operator === 'and not' && !eat('NOT')) return;
          const next = name('literal');
          if (
            !next ||
            more.length >= 14 ||
            tokens.some((t) => t.startsWith('#') || t.startsWith('$'))
          )
            return;
          more.push(next);
        }
      }
      labels = { left, operator, right, ...(more.length ? { more } : {}) };
    } else labels = { left };
  }
  let result: InstanceCount = { kind: 'all' };
  // An unquoted integer is a position in the document, never a row title.
  // Only opt in for consumers with an authoritative timeline row snapshot.
  function position(): InstanceCount['rowPosition'] {
    const comparison = tokens[i];
    const value = tokens[i + 1];
    if (
      !ordered ||
      !/^[1-9]\d*$/.test(value) ||
      !Number.isSafeInteger(Number(value))
    )
      return;
    if (
      comparison !== '=' &&
      comparison !== '!=' &&
      comparison !== '<' &&
      comparison !== '>' &&
      comparison !== '<=' &&
      comparison !== '>='
    )
      return;
    i += 2;
    return { comparison, position: Number(value) };
  }
  const times: TimeCondition[] = [];
  if (eat('WHERE')) {
    if (allowGroup && eat('GROUP')) {
      // GROUP tests the whole scene independently of its label set. Keep
      // the extended literal grammar out of partial archives and ID lookups.
      if (aliases?.size || labels?.operator === 'not' ||
          (labels?.operator && !sets) ||
          tokens.some(token => token.startsWith('#') || token.startsWith('$'))) return;
      const absent = eat('!=');
      // Only the label-specific negative example unambiguously says
      // the group must be absent from the whole instance.
      if (absent ? !labels : !eat('=')) return;
      const group = name('literal');
      if (!group) return;
      if (eat('AND')) {
        if (!eat('ROW')) return;
        const ordinal = position();
        if (ordinal) result.rowPosition = ordinal;
        else {
          const exclude = sets && eat('!=');
          if (!exclude && !eat('=')) return;
          const row = name('literal');
          if (!row) return;
          result = { kind: 'row', row, ...(exclude ? { exclude: true } : {}) };
        }
      }
      if (i !== tokens.length) return;
      return { ...result, labels, group: { name: group, absent } };
    }
    do {
      if (eat('ROW')) {
        if (result.kind !== 'all' || result.rowPosition) return;
        const ordinal = position();
        if (ordinal) {
          result.rowPosition = ordinal;
          continue;
        }
        const exclude = eat('!=');
        if (!exclude && !eat('=')) return;
        if (eat('(')) {
          if (exclude || !eat('$THIS_BUTTON') || !eat(')')) return;
          result = { kind: 'self' };
        } else {
          const row = name('row');
          if (!row) return;
          result = { kind: 'row', row, ...(exclude ? { exclude: true } : {}) };
        }
      } else {
        const field = eat('START')
          ? 'startTime'
          : eat('END')
            ? 'endTime'
            : allowGroup && sets && result.kind === 'row' && !result.exclude && !aliases?.size
              ? 'duration'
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
        const seconds = comparisonSeconds(tokens[i++]);
        if (seconds === undefined) return;
        times.push({ field, comparison, seconds });
      }
    } while (eat('AND'));
  }
  if (i !== tokens.length || used.size !== (aliases?.size ?? 0)) return;
  if (times.length) result.times = times;
  if (labels) result.labels = labels;
  return result;
}
