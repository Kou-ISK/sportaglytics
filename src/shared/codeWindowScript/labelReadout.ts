import { binding, type InstanceCount } from './instanceCount';
import { parseSelection, type CountNames } from './instanceSelection';
import { parseLabelMeasure } from './labelCount';

export type LabelReadout =
  | { kind: 'lastString'; group: string }
  | { kind: 'labelNumber'; position: number }
  | { kind: 'numberCount'; group?: string }
  | {
      kind: 'uniqueString';
      group: string;
      where?: { group: string; name: string };
    };

type Query = Exclude<InstanceCount, { kind: 'self' }>;

// Hudl STRING example 1, NUMBER COUNT and UNIQUE STRING examples 1, 3, 4.
// Read the whole program, including the variable binding. No writes or movies.
export function labelReadout(
  lines: string[],
  names: CountNames,
): { query: Query; range: LabelReadout } | undefined {
  if (lines.length !== 1 && lines.length !== 2) return;
  const entry = lines.length === 2 ? binding(lines[0]) : undefined;
  if (lines.length === 2 && !entry) return;
  const output = lines[lines.length - 1];
  const unique =
    /^SHOW[ \t]+UNIQUE[ \t]+STRING[ \t]*\([ \t]*(?:(\$\w+)[ \t]*,[ \t]*)?"([^"\\\x00-\x1f]{1,4096})"[ \t]*,[ \t]*1[ \t]*\)$/i.exec(
      output,
    );
  const text =
    /^SHOW[ \t]+STRING[ \t]*\([ \t]*(\$\w+)[ \t]*,[ \t]*"([^"\\\x00-\x1f]{1,4096})"[ \t]*\)$/i.exec(
      output,
    );
  const number =
    /^SHOW[ \t]+NUMBER[ \t]+COUNT[ \t]*\([ \t]*(INSTANCES|\$\w+)(?:[ \t]*,[ \t]*"([^"\\\x00-\x1f]{1,4096})")?[ \t]*\)$/i.exec(
      output,
    );
  // NUMBER examples 3 and 4 select the instance before reading labels.
  // A position indexes scenes, not numeric labels spread across scenes.
  const value =
    /^SHOW[ \t]+NUMBER[ \t]*\([ \t]*(INSTANCES|\$\w+)(?:[ \t]*,[ \t]*([1-9]\d{0,5}))?[ \t]*\)$/i.exec(output);
  const args = unique ?? text ?? number ?? value;
  if (!args || (args[2] !== undefined && !args[2].trim())) return;
  if (entry ? args[1] !== entry.name : args[1]?.startsWith('$')) return;
  const range: LabelReadout = value
    ? { kind: 'labelNumber', position: Number(value[2] ?? 1) }
    : unique
    ? { kind: 'uniqueString', group: unique[2] }
    : text
      ? { kind: 'lastString', group: text[2] }
      : { kind: 'numberCount', ...(args[2] && { group: args[2] }) };
  if (!entry) return { query: { kind: 'all' }, range };
  if (range.kind === 'uniqueString' && entry.value.startsWith('"')) {
    const pair = parseLabelMeasure(entry.value)?.tally;
    if (pair?.kind !== 'pair' || !pair.name) return;
    return {
      query: { kind: 'all' },
      range: { ...range, where: { group: pair.group, name: pair.name } },
    };
  }
  const tail = /[ \t]+LIMIT[ \t]+-1[ \t]*,[ \t]*1$/i.exec(entry.value);
  if (!!text !== !!tail) return;
  const expression = tail ? entry.value.slice(0, tail.index) : entry.value;
  const query = parseSelection(expression, names);
  if (
    query?.kind !== 'row' ||
    query.exclude ||
    query.labels ||
    query.times ||
    query.group ||
    query.tally
  )
    return;
  return { query, range };
}
