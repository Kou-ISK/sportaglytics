import { expectedButtonState, stateOperandStart } from './stateReferences';

type Anchor = { window: string; key: string };
interface Term extends Anchor {
  expected: string;
  variable?: string;
}
type Join = 'and' | 'or';
export interface WindowCondition {
  terms: Term[];
  operator?: Join;
  /** Alternatives of conjunctions, shared by evaluation and write exclusion. */
  paths: number[][];
}

export function windowGuard(
  line: string,
  declarations: ReadonlyMap<string, Anchor>,
  allowStateNot = false,
): { condition: WindowCondition; body: string } | undefined {
  const start = /^if\s*\(\s*/i.exec(line);
  if (!start || !line.endsWith(')') || line.length > 16384) return;
  let rest = line.slice(start[0].length, -1);
  const terms: Term[] = [];
  const keys: string[] = [];
  function comparison(): number[][] | undefined {
    const { operand, negated } = stateOperandStart(rest, allowStateNot);
    const match =
      /^(?:button\s+(?:"([^"]+)"|'([^']+)')\s+state\s+in\s+window\s+(?:"([^"]+)"|'([^']+)')|\$([a-z_][a-z0-9_]*))\s*(!=|=|<|>)\s*([01])\s*/i.exec(
        operand,
      );
    if (!match) return;
    const variable = match[5];
    const anchor = variable
      ? declarations.get(variable)
      : { key: match[1] ?? match[2], window: match[3] ?? match[4] };
    if (
      !anchor ||
      [anchor.key, anchor.window].some(
        (s) => !s.trim() || s.length > 4096 || /[\\\x00-\x1f]/.test(s),
      )
    )
      return;
    keys.push(JSON.stringify([anchor.window, anchor.key]));
    const expected = expectedButtonState(match[6], match[7]);
    if (expected === undefined) return;
    rest = operand.slice(match[0].length);
    if (negated) {
      if (!rest.startsWith(')')) return;
      rest = rest.slice(1).trimStart();
    }
    terms.push({
      ...anchor,
      variable,
      expected: negated ? (expected === '1' ? '0' : '1') : expected,
    });
    return [[terms.length - 1]];
  }

  // One connective per level. Only explicit parentheses determine grouping.
  // At most eight comparisons bound both the parse and the cross-product.
  function group(
    depth: number,
  ): Pick<WindowCondition, 'operator' | 'paths'> | undefined {
    if (depth > 7) return;
    let operator: Join | undefined;
    let paths: number[][] = [];
    while (terms.length < 8) {
      let member: number[][] | undefined;
      if (rest.startsWith('(')) {
        rest = rest.slice(1).trimStart();
        member = group(depth + 1)?.paths;
      } else member = comparison();
      if (!member) return;
      if (operator === 'and')
        paths = paths.flatMap((left) =>
          member.map((right) => [...left, ...right]),
        );
      else paths.push(...member);
      if (rest.startsWith(depth ? ')' : ',')) {
        rest = rest.slice(1).trimStart();
        return { operator, paths };
      }
      const join = /^(and|or)\b\s*/i.exec(rest);
      if (!join) return;
      const next = join[1].toLowerCase() === 'and' ? 'and' : 'or';
      if (operator && operator !== next) return;
      operator = next;
      rest = rest.slice(join[0].length);
    }
  }
  const expression = group(0);
  if (!expression || !rest) return;
  // A shared switch may select mutually exclusive branches, e.g.
  // (A=1 AND B=1) OR (A=0 AND C=1). Neither a repeated comparison
  // nor both polarities on one path are valid partitions.
  for (const [i, key] of keys.entries()) {
    const earlier = keys.indexOf(key);
    if (earlier === i) continue;
    if (
      keys.lastIndexOf(key) !== i ||
      terms[i].expected === terms[earlier].expected ||
      expression.paths.some(
        (path) =>
          (path.includes(i) || path.includes(earlier)) &&
          (path.length < 2 || (path.includes(i) && path.includes(earlier))),
      )
    )
      return;
  }
  return { condition: { terms, ...expression }, body: rest };
}
