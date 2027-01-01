import { qualifiedNames } from './qualifiedNames';
import { selectionLimit, type SelectionLimit } from './selectionLimit';
import {
  binding,
  bindNames,
  namedRowSelection,
  qualifiedRow,
  type InstanceCount,
} from './instanceCount';
import { parseCountSelection, type CountNames } from './instanceSelection';
import { parseLabelMeasure } from './labelCount';

export type LabelReadout = (
  | { kind: 'lastString'; group: string }
  | { kind: 'labelNumber'; position: number }
  | { kind: 'numberCount'; group?: string }
  | {
      kind: 'uniqueString';
      group: string;
      where?: { group: string; name: string };
    }
) & { limit?: SelectionLimit };

type Query = Exclude<InstanceCount, { kind: 'self' }>;

// Hudl STRING example 1, NUMBER COUNT and UNIQUE STRING examples 1, 3, 4.
// Read the whole program, including the variable binding. No writes or movies.
export function labelReadout(
  lines: string[],
  names: CountNames,
): { query: Query; range: LabelReadout } | undefined {
  if (!lines.length || lines.length > 6) return;
  // Resolve a final assignment as a value only, never by replacing text
  // inside a quoted name. Every prior binding must feed the selection.
  let output = lines.at(-1)!;
  let end = lines.length - 1;
  const ref = /^SHOW[ \t]+(\$\w+)$/i.exec(output);
  if (ref) {
    const result = end && binding(lines[--end]);
    if (
      !result ||
      result.name !== ref[1] ||
      !/^(?:NUMBER|STRING|UNIQUE)\b/i.test(result.value)
    )
      return;
    output = 'SHOW ' + result.value;
  }
  const entry = end ? binding(lines[end - 1]) : undefined;
  if (end && !entry) return;
  const aliases = bindNames(lines.slice(0, Math.max(0, end - 1)), entry?.name);
  if (
    !aliases ||
    (ref &&
      [entry?.name, ...aliases.keys()].some(
        (key) => key?.toUpperCase() === ref[1].toUpperCase(),
      ))
  )
    return;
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
    /^SHOW[ \t]+NUMBER[ \t]*\([ \t]*(INSTANCES|\$\w+)(?:[ \t]*,[ \t]*([1-9]\d{0,5}))?[ \t]*\)$/i.exec(
      output,
    );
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
  if (
    !aliases.size &&
    range.kind === 'uniqueString' &&
    entry.value.startsWith('"')
  ) {
    const pair = parseLabelMeasure(entry.value)?.tally;
    if (pair?.kind === 'pair' && pair.name)
      return {
        query: { kind: 'all' },
        range: { ...range, where: { group: pair.group, name: pair.name } },
      };
  }
  const tail = /[ \t]+LIMIT[ \t]+(-?\d+)(?:[ \t]*,[ \t]*(-?\d+))?$/i.exec(
    entry.value,
  );
  const limit = tail && selectionLimit(tail[1], tail[2]);
  if (tail && !limit) return;
  // STRING has a documented singleton example. Do not choose between
  // different values in a set with several scenes.
  if (text && (!limit || limit.take !== 1 || limit.offset < -1)) return;
  const expression = entry.value.slice(0, tail?.index).trim();
  const query = qualifiedNames(expression, names, aliases) ?? (aliases.size
    ? (parseCountSelection(expression, names, aliases, true, true) ??
      namedRowSelection(expression, names, aliases))
    : (parseCountSelection(expression, names, undefined, true, true) ?? qualifiedRow(expression)));
  if (
    !query ||
    query.kind === 'self' ||
    (query.kind === 'row' && query.exclude) ||
    (query.tally && query.tally.kind !== 'intersection')
  )
    return;
  if (limit && !(text && limit.offset === -1)) range.limit = limit;
  return { query, range };
}
