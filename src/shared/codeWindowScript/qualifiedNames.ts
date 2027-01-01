import type { InstanceCount } from './instanceCount';
import type { CountNames } from './instanceSelection';

type Pair = { group: string; name: string };
type Qualified = { row: string; pairs: Pair[]; label?: string };

// Compose BUTTON NAME with the explicit group:value form of Code & Report
// Events. Inspect only tokens from the original script. The literal group
// is a constraint on the event, not a role inferred from the label button.
export function boundPairs(
  expression: string,
  names: CountNames | undefined,
  aliases: ReadonlyMap<string, string>,
  shared?: Set<string>,
): Qualified | undefined {
  if (!names || expression.length > 16384) return;
  const consumed = new Set<string>();
  let reference = false;
  let rest = expression;
  const read = (role: 'row' | 'label') => {
    const token =
      /^(?:"([^"\\\x00-\x1f]+)"|#"([^"\\\x00-\x1f]+)"|#'([^'\\\x00-\x1f]+)'|(\$[A-Za-z]\w*))/.exec(
        rest,
      );
    if (!token) return;
    rest = rest.slice(token[0].length);
    let value = token[1];
    if (!value) {
      const variable = token[4];
      const id = variable ? aliases.get(variable) : (token[2] ?? token[3]);
      if (!id || (names.aliasIds && !names.aliasIds.has(id))) return;
      if (variable) consumed.add(variable);
      const title = names[role].get(id);
      if (!title || names[role === 'row' ? 'label' : 'row'].has(id)) return;
      value = title;
      reference = true;
    }
    if (value.trim() && value.length <= 1024 && !/[\\\x00-\x1f]/.test(value))
      return value;
  };
  const pairs: Pair[] = [];
  let label: string | undefined;
  for (;;) {
    const group = /^"([^"\\\x00-\x1f]{1,1024})"[ \t]*:[ \t]*/.exec(rest);
    // The front timeline can also require a plain phase label on
    // that same scene. A FROM request validates its narrower shape
    // separately and must never discard this constraint.
    if (!group && pairs.length === 1) {
      label = read('label');
      if (!label) return;
      break;
    }
    if (!group?.[1].trim() || pairs.some((p) => p.group === group[1])) return;
    rest = rest.slice(group[0].length);
    const name = read('label');
    if (!name) return;
    pairs.push({ group: group[1], name });
    const and = /^[ \t]+AND[ \t]+/i.exec(rest);
    if (!and) break;
    if (pairs.length === 2) return;
    rest = rest.slice(and[0].length);
  }
  const where = /^[ \t]+WHERE[ \t]+ROW[ \t]*=[ \t]*/i.exec(rest);
  if (!where) return;
  rest = rest.slice(where[0].length);
  const row = read('row');
  if (!row || rest || !reference || (!shared && aliases.size !== consumed.size))
    return;
  for (const name of consumed) shared?.add(name);
  return { row, pairs, ...(label && { label }) };
}

export function qualifiedNames(
  expression: string,
  names: CountNames | undefined,
  aliases: ReadonlyMap<string, string>,
  shared?: Set<string>,
): InstanceCount | undefined {
  const result = boundPairs(expression, names, aliases, shared);
  if (!result) return;
  const { row, pairs } = result;
  if (pairs.length === 2)
    return { kind: 'row', row, tally: { kind: 'intersection', pairs } };
  const [{ group, name }] = pairs;
  return {
    kind: 'row',
    row,
    group: { name: group, value: name, absent: false },
    ...(result.label && { labels: { left: result.label } }),
  };
}
