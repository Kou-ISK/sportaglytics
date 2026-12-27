// Parsers that receive tokenized variables omit the leading dollar sign.
// Neither spelling can shadow an authored button's identity.
export function isReservedVariable(name: string): boolean {
  return /^\$?(?:this_button|button_id)$/i.test(name);
}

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
  if (!prefix || isReservedVariable(prefix[1])) return;
  const state = readReference(source.slice(prefix[0].length));
  if (!state || state.rest.trim()) return;
  return { variable: prefix[1], reference: state.reference };
}

// Hudl BUTTON STATE has two defined outputs. Only reduce predicates with
// exactly one matching output. Unknown state never implies "up".
export function expectedButtonState(operator: string, value: string) {
  if (value !== '0' && value !== '1') return;
  if (operator === '=') return value;
  if (operator === '!=') return value === '1' ? '0' : '1';
  if (operator === '>' && value === '0') return '1';
  if (operator === '<' && value === '1') return '0';
}

// Hudl STATE permits NOT, AND and OR. Restrict NOT to one explicitly
// parenthesized comparison. Parse the operand with the caller's existing
// namespace rules, never by replacing text inside a quoted name or ID.
export function stateOperandStart(source: string, allowStateNot: boolean) {
  const prefix = allowStateNot && /^\s*not\s*\(\s*/i.exec(source);
  return prefix
    ? { operand: source.slice(prefix[0].length), negated: true }
    : { operand: source, negated: false };
}

export function stateComparisonSuffix(source: string, negated: boolean, groupEnd = false) {
  // The close parenthesis belongs to this comparison, not to IF. This
  // excludes nested NOT, NOT of a composite and unbalanced comparisons.
  const match = (negated
    ? /^\s*(!=|=|<|>)\s*([01])\s*\)\s*(or\b|and\b|,|\))/i
    : /^\s*(!=|=|<|>)\s*([01])\s*(or\b|and\b|,|\))/i
  ).exec(source);
  if (!match || (!groupEnd && match[3] === ')')) return;
  const expected = expectedButtonState(match[1], match[2]);
  if (expected === undefined) return;
  // Flip only a valid comparison's expected bit. The original reference
  // must still resolve to an eligible boolean in the document snapshot.
  return {
    expected: negated ? (expected === '1' ? '0' : '1') : expected,
    operator: match[3].toLowerCase(),
    rest: source.slice(match[0].length),
  };
}

export function readStateTerm(
  source: string, aliases: ReadonlyMap<string, StateReference>,
  selfNames?: ReadonlyMap<string, string>,
  allowStateNot = false, groupEnd = false,
) {
  const { operand, negated } = stateOperandStart(source, allowStateNot);
  const alias = /^\s*\$([A-Za-z_][A-Za-z0-9_]*)/.exec(operand);
  // BUTTON $var STATE uses a name, unlike a variable that already
  // contains a STATE. Only explicit, immutable ($THIS_BUTTON) bindings.
  const self = selfNames && /^\s*button\s+\$([A-Za-z_][A-Za-z0-9_]*)\s+state\b/i.exec(operand);
  const variable = alias ?? self;
  const direct = variable ? undefined : readReference(operand);
  const key = self && selfNames?.get(self[1]);
  const reference: StateReference | undefined = alias ? aliases.get(alias[1])
    : key ? { by: 'name', key } : direct?.reference;
  const rest = variable ? operand.slice(variable[0].length) : direct?.rest;
  if (!reference || !rest) return;
  const comparison = stateComparisonSuffix(rest, negated, groupEnd);
  if (!comparison) return;
  return {
    variable: variable?.[1],
    term: { ...reference, recording: comparison.expected === '1' },
    negated,
    operator: comparison.operator,
    rest: comparison.rest,
  };
}

/** Index the entire document before filtering executable roles. An inert
 * duplicate is still a collision. Bind by authored identity, never output. */
export function stateIndex<T extends { name: string; scriptIdentifier?: string }>(
  buttons: readonly T[],
) {
  const name = new Map<string, T | null>();
  const id = new Map<string, T | null>();
  for (const button of buttons) {
    const key = button.name;
    if (key && key === key.trim() && key.length <= 4096 && !/[\\\x00-\x1f]/.test(key))
      name.set(key, name.has(key) ? null : button);
    const identifier = button.scriptIdentifier;
    if (identifier) id.set(identifier, id.has(identifier) ? null : button);
  }
  return { name, id };
}

/** Hudl BUTTON STATE, example 1. The complete script must be one read,
 * optionally via one immutable variable. No substitution into other code. */
export function readStateDisplay(source: string): StateReference | undefined {
  if (source.length > 16384) return;
  const lines = source.split(/\r\n?|\n/);
  if (lines.length > 128) return;
  const statements = lines.map(line => line.trim()).filter(s => s && !s.startsWith('//'));
  if (statements.length === 2) {
    const state = readStateDeclaration(statements[0]);
    const show = /^show\s+\$([a-z_][a-z0-9_]*)$/i.exec(statements[1]);
    if (state && show?.[1] === state.variable)
      return state.reference;
  }
  if (statements.length !== 1 || !/^show\s/i.test(statements[0])) return;
  const read = readReference(statements[0].slice(4));
  if (read && !read.rest.trim()) return read.reference;
}

export function readsAuthoredName(source: string, names: ReadonlySet<string>) {
  if (source.length > 16384) return false;
  for (const line of source.split(/\r\n?|\n/)) {
    if (line.trimStart().startsWith('//')) continue;
    // Consume strings first when they start before a potential reference.
    // SHOW 'BUTTON "A" STATE' is literal prose, not a read of A.
    const tokens = /"[^"]*"|'[^']*'|\bbutton\s+(?:"([^"]+)"|'([^']+)')\s+state\b|\bcode\s*(?:id\b\s*)?(?:"([^"]+)"|'([^']+)')/gi;
    for (const match of line.matchAll(tokens)) {
      const key = match[1] ?? match[2] ?? match[3] ?? match[4];
      if (key && names.has(key)) return true;
    }
  }
  return false;
}

/** A write may occupy a slot more than once only if every pair disagrees
 * about at least one and the same resolved input. Each map contains the
 * facts that must hold, never facts that merely can hold (OR / ELSE).
 * Evaluate all arms afterwards even when their guards are false. */
export function exclusiveWrites<Slot, Input>() {
  const rows = new Map<Slot, Array<ReadonlyMap<Input, boolean>>>();
  return (slot: Slot, required: ReadonlyMap<Input, boolean> = new Map()) => {
    const previous = rows.get(slot) ?? [];
    for (const prior of previous) {
      let disjoint = false;
      for (const [ref, value] of required) {
        if (prior.get(ref) === !value) {
          disjoint = true;
          break;
        }
      }
      if (!disjoint) return false;
    }
    previous.push(required);
    rows.set(slot, previous);
    return true;
  };
}
