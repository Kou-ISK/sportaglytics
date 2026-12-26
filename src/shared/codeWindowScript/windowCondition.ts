import { stateComparisonSuffix, stateOperandStart } from './stateReferences';

// Conditions reference explicitly open documents. Parse the entire
// prefix, including separators, before resolving any recording state.
type Anchor = { window: string; key: string };
interface Term extends Anchor {
  expected: string;
  variable?: string;
}
export interface WindowCondition {
  terms: Term[];
  operator?: 'and' | 'or';
}

export function windowGuard(
  line: string,
  declarations: ReadonlyMap<string, Anchor>,
  allowStateNot = false,
): { condition: WindowCondition; body: string } | undefined {
  const start = /^if\s*\(\s*/i.exec(line);
  if (!start || !line.endsWith(')')) return;
  let rest = line.slice(start[0].length, -1);
  const condition: WindowCondition = { terms: [] };
  const keys = new Set<string>();
  while (condition.terms.length < 8) {
    const { operand, negated } = stateOperandStart(rest, allowStateNot);
    const match =
      /^(?:button\s+(?:"([^"]+)"|'([^']+)')\s+state\s+in\s+window\s+(?:"([^"]+)"|'([^']+)')|\$([a-z_][a-z0-9_]*))/i.exec(
        operand,
      );
    if (!match) return;
    const variable = match[5];
    const anchor = variable
      ? declarations.get(variable)
      : { key: match[1] ?? match[2], window: match[3] ?? match[4] };
    if (
      !anchor ||
      keys.has(JSON.stringify([anchor.window, anchor.key])) ||
      [anchor.key, anchor.window].some(
        (s) => !s.trim() || s.length > 4096 || /[\\\x00-\x1f]/.test(s),
      )
    )
      return;
    keys.add(JSON.stringify([anchor.window, anchor.key]));
    const comparison = stateComparisonSuffix(
      operand.slice(match[0].length),
      negated,
    );
    if (!comparison) return;
    condition.terms.push({
      ...anchor,
      variable,
      expected: comparison.expected,
    });
    rest = comparison.rest.trimStart();
    const next = comparison.operator;
    if (next === ',') return { condition, body: rest };
    if (next !== 'and' && next !== 'or') return;
    if (condition.operator && condition.operator !== next) return;
    condition.operator = next;
  }
}
