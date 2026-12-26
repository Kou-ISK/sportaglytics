import { binding, linesOf, type InstanceCount } from './instanceCount';
import { parseSelection, type CountNames } from './instanceSelection';

export type ReportSlice = {
  query: Exclude<InstanceCount, { kind: 'self' }>;
  range:
    | { kind: 'overlap'; other: Extract<InstanceCount, { kind: 'row' }> }
    | { kind: 'index'; index: number }
    | { kind: 'limit'; offset: number; take: number };
};

// Hudl's fourth Overlap example selects one of two named rows for
// both the movie and the count. Never guess which side of a bare
// OVERLAP is requested or whether the caller wants intersection clips.
function overlap(lines: string[], names: CountNames): ReportSlice | undefined {
  const pair = binding(lines[0]);
  const count = binding(lines[2]);
  if (!pair || !count || count.name.toUpperCase() === pair.name.toUpperCase())
    return;
  const args = /^OVERLAP[ \t]*\((.+)\)$/i.exec(pair.value)?.[1];
  const row = /^SHOW[ \t]+(\$\w+)[ \t]+(WHERE[ \t]+ROW[ \t]*=[ \t]*.+)$/i.exec(
    lines[1],
  );
  const tally =
    /^COUNT[ \t]+(\$\w+)[ \t]+(WHERE[ \t]+ROW[ \t]*=[ \t]*.+)$/i.exec(
      count.value,
    );
  if (
    !args ||
    row?.[1] !== pair.name ||
    tally?.[1] !== pair.name ||
    /^SHOW[ \t]+(\$\w+)$/i.exec(lines[3])?.[1] !== count.name
  )
    return;
  function one(text: string) {
    const q = parseSelection(text.trim(), names);
    if (q?.kind === 'row' && !q.exclude && !q.times && !q.labels?.operator)
      return q;
  }
  const target = one('instances ' + row[2]);
  if (!target || target.row !== one('instances ' + tally[2])?.row) return;
  const separator = [...args.matchAll(/"[^"]*"|'[^']*'|,/g)].filter(
    (m) => m[0] === ',',
  );
  if (separator.length !== 1) return;
  const left = one(args.slice(0, separator[0].index));
  const right = one(args.slice(separator[0].index + 1));
  if (!left || !right || left.row === right.row) return;
  if (left.row === target.row)
    return { query: left, range: { kind: 'overlap', other: right } };
  if (right.row === target.row)
    return { query: right, range: { kind: 'overlap', other: left } };
}

// Read complete report programs only. An ordinal never becomes a recording
// role, seek, edit, or a request to open a movie without the user's action.
export function parseReportSlice(
  source: string,
  names: CountNames,
  extended = true,
): ReportSlice | undefined {
  const lines = linesOf(source);
  if (extended && lines.length === 4) return overlap(lines, names);
  if (lines.length < 2 || lines.length > 3) return;
  const variable = binding(lines[0]);
  if (!variable) return;
  const show = (line: string) =>
    /^SHOW[ \t]+(\$\w+)$/i.exec(line)?.[1] === variable.name;
  const ordinal = /^LENGTH[ \t]+INSTANCES?\[(-?[1-9]\d*)\]$/i.exec(
    variable.value,
  );
  if (ordinal) {
    const index = Number(ordinal[1]);
    if (lines.length !== 2 || !show(lines[1]) || !Number.isSafeInteger(index))
      return;
    return { query: { kind: 'all' }, range: { kind: 'index', index } };
  }
  const counted =
    /^SHOW[ \t]+COUNT[ \t]+(\$\w+)$/i.exec(lines[1])?.[1] === variable.name;
  if (
    lines.length === 3
      ? !counted || !show(lines[2])
      : !counted && !show(lines[1])
  )
    return;
  const suffix = /[ \t]LIMIT[ \t]+(-?\d+)(?:[ \t]*,[ \t]*(-?\d+))?$/i.exec(
    variable.value,
  );
  if (!suffix) return;
  const query = parseSelection(
    variable.value.slice(0, suffix.index).trim(),
    names,
  );
  if (
    !query ||
    query.kind === 'self' ||
    query.times ||
    query.labels?.operator ||
    (query.kind === 'row' && query.exclude) ||
    (query.kind === 'all' && query.labels)
  )
    return;
  // The documented last-row form is a special pair. Do not generalize
  // negative offsets, mixed signs or reverse traversal from that example.
  if (
    suffix[1] === '-1' &&
    suffix[2] === '-1' &&
    query.kind === 'row' &&
    !query.labels
  )
    return { query, range: { kind: 'limit', offset: -1, take: 1 } };
  const offset = suffix[2] === undefined ? 0 : Number(suffix[1]);
  const take = Number(suffix[2] ?? suffix[1]);
  if (
    suffix[1].startsWith('-') ||
    take < 1 ||
    !Number.isSafeInteger(offset + take)
  )
    return;
  return { query, range: { kind: 'limit', offset, take } };
}
