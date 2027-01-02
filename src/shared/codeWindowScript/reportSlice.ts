import { labelReadout, type LabelReadout } from './labelReadout';
import { afterEvent } from './afterEvent';
import { selectionLimit } from './selectionLimit';
import { guardedShow, readOpenOutput, boundFromOutput, type OpenOutput } from './openOutput';
import { binding, bindNames, linesOf, qualifiedRow, type InstanceCount } from './instanceCount';
import { parseCountSelection, parseSelection, type CountNames } from './instanceSelection';

export type ReportSlice = {
  query: Exclude<InstanceCount, { kind: 'self' }>;
  range:
    | OpenOutput
    | LabelReadout
    | { kind: 'afterEvent'; anchor: Extract<InstanceCount,{kind:'row'}>; seconds:number }
    | { kind: 'overlap'; unique?: true; other: Extract<InstanceCount, { kind: 'row' }> }
    | { kind: 'index'; index: number }
    | { kind: 'firstLabel'; label: string; offset: number; take?: number }
    | { kind: 'limit'; offset: number; take: number; measure?: 'count' | 'seconds' };
};

// Only a numeric SHOW is eligible for the existing restricted metric IPC.
// A selection that also opens a movie is handled on a different path.
export function numericReading(slice: (ReportSlice & { movie?: boolean }) | undefined) {
  return !!slice && !slice.movie && (slice.range.kind === 'labelNumber' ||
    slice.range.kind === 'numberCount' || slice.range.kind === 'index' ||
    slice.range.kind === 'firstLabel' ||
    (slice.range.kind === 'limit' && !!slice.range.measure));
}

// Hudl's fourth Overlap example selects one of two named rows for
// both the movie and the count. Never guess which side of a bare
// OVERLAP is requested or whether the caller wants intersection clips.
function overlap(lines: string[], names: CountNames): ReportSlice | undefined {
  const pair = binding(lines[0]);
  const count = binding(lines[2]);
  if (!pair || !count || count.name.toUpperCase() === pair.name.toUpperCase())
    return;
  const operator = /^(OVERLAP|UNIQUE)[ \t]*\((.+)\)$/i.exec(pair.value);
  const args = operator?.[2];
  const mode = operator?.[1].toUpperCase() === 'UNIQUE' ? { unique: true as const } : {};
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
    const q = parseSelection(text.trim(), names) ?? qualifiedRow(text.trim());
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
    return { query: left, range: { kind: 'overlap', ...mode, other: right } };
  if (right.row === target.row)
    return { query: right, range: { kind: 'overlap', ...mode, other: left } };
}

// INDEX OF is a one-based position inside the requested set, not
// the source ID or the offset in the entire timeline. LIMIT 1,-1 in
// Hudl's example excludes the first scene and keeps the rest.
function firstLabel(
  lines: string[],
  names: CountNames,
): ReportSlice | undefined {
  if (!lines.length || lines.length > 2) return;
  const variable = lines.length === 2 ? binding(lines[0]) : undefined;
  const output = /^SHOW[ \t]+(.+)$/i.exec(lines[lines.length - 1])?.[1];
  if (!output || (lines.length === 2 && variable?.name !== output)) return;
  const parts =
    /^INDEX[ \t]+OF[ \t]+(#?"[^"]+"|#?'[^']+')[ \t]+IN[ \t]+(INSTANCES\b.+|INSTANCES)$/i.exec(
      variable?.value ?? output,
    );
  if (!parts) return;
  const target = parseSelection(parts[1], names);
  if (target?.kind !== 'all' || !target.labels || target.labels.operator)
    return;
  const limit = /[ \t]+LIMIT[ \t]+(\d+)(?:[ \t]*,[ \t]*(-?\d+))?$/i.exec(
    parts[2],
  );
  const query = parseSelection(parts[2].slice(0, limit?.index).trim(), names);
  if (
    !query ||
    query.kind === 'self' ||
    query.labels ||
    query.times ||
    (query.kind === 'row' && query.exclude)
  )
    return;
  const offset = limit?.[2] ? Number(limit[1]) : 0;
  const take =
    !limit || limit[2] === '-1' ? undefined : Number(limit[2] ?? limit[1]);
  if (
    !Number.isSafeInteger(offset + (take ?? 0)) ||
    (take !== undefined && take < 1)
  )
    return;
  return {
    query,
    range: {
      kind: 'firstLabel',
      label: target.labels.left,
      offset,
      ...(take !== undefined ? { take } : {}),
    },
  };
}

// Selection, position, then measurement. Restrict this form to an
// explicit INSTANCES set. The length of a label may use a different clock.
// A scalar assignment followed by SHOW never pairs a count with a movie.
function boundedMeasure(lines: string[], names: CountNames): ReportSlice | undefined {
  const show = /^SHOW[ \t]+(.+)$/i.exec(lines.at(-1) ?? '');
  if (!show) return;
  let output = show[1];
  let end = lines.length - 1;
  let result: string | undefined;
  if (output.startsWith('$')) {
    const assignment = end > 0 && binding(lines[--end]);
    if (!assignment || output !== assignment.name) return;
    result = assignment.name.toUpperCase();
    output = assignment.value;
  }
  const measure = /^(COUNT|LENGTH)[ \t]+(.+)$/i.exec(output);
  if (!measure) return;
  let selection = measure[2];
  let variable: string | undefined;
  if (selection.startsWith('$')) {
    const entry = end > 0 && binding(lines[--end]);
    if (!entry || entry.name !== selection || result === entry.name.toUpperCase()) return;
    variable = entry.name;
    selection = entry.value;
  }
  if (!/^INSTANCES\b/i.test(selection)) return;
  const tail = /[ \t]+LIMIT[ \t]+(-?\d+)(?:[ \t]*,[ \t]*(-?\d+))?$/i.exec(selection);
  if (!tail) return;
  const span = selectionLimit(tail[1], tail[2]);
  const ids = bindNames(lines.slice(0, end), variable);
  if (!span || !ids || [...ids.keys()].some(k => k.toUpperCase() === result)) return;
  const query = parseCountSelection(selection.slice(0, tail.index), names, ids, true, true);
  if (!query || query.kind === 'self' || query.tally) return;
  return { query, range: {kind: 'limit', ...span,
    measure: measure[1].toUpperCase() === 'LENGTH' ? 'seconds' : 'count'} };
}

// Read complete report programs only. An ordinal never becomes a recording
// role, seek, edit, or a request to open a movie without the user's action.
export function parseReportSlice(
  source: string,
  names: CountNames,
  extended = true,
): ReportSlice | undefined {
  const lines = linesOf(source);
  if (extended && lines.length === 1) {
    const range = readOpenOutput(lines[0]);
    if (range) return {query:{kind:'all'},range};
  }
  if (extended && lines.length <= 6) {
    // A saved BUTTON NAME alias may precede the same limited set used
    // for both the number and movie. Reuse the numeric path's role,
    // alias consumption, time and range checks. The final SHOW must
    // refer to the set itself, never an alias or a derived scalar.
    if (lines.length >= 4) {
      const set = binding(lines.at(-3)!);
      if (set && /^SHOW[ \t]+COUNT[ \t]+(\$\w+)$/i.exec(lines.at(-2)!)?.[1] === set.name &&
          /^SHOW[ \t]+(\$\w+)$/i.exec(lines.at(-1)!)?.[1] === set.name) {
        const result = boundedMeasure(lines.slice(0, -1), names);
        if (result?.query.kind === 'row' && result.range.kind === 'limit' &&
            result.range.measure === 'count') {
          const { offset, take } = result.range;
          return {query: result.query, range: {kind: 'limit', offset, take}};
        }
      }
    }
    const range = boundFromOutput(lines, names);
    if (range) return {query:{kind:"all"},range};
    const readout = labelReadout(lines, names) ?? boundedMeasure(lines, names);
    if (readout) return readout;
  }
  if (extended && lines.length <= 2) {
    if (lines.length === 2) {
      const assignment = binding(lines[0]);
      const display = /^show\s+(\$\w+)$/i.exec(lines[1]);
      const guard = guardedShow(lines[1]);
      const variable = display?.[1] ?? guard?.expression;
      if (assignment && variable === assignment.name && /^COUNT\s+/i.test(assignment.value)) {
        const count = readOpenOutput('SHOW ' + assignment.value);
        if (count && count.kind !== 'open') {
          const range = guard ? { ...count, ...guard.condition } : count;
          return {query:{kind:'all'},range};
        }
      }
    }
    const position = firstLabel(lines, names);
    if (position) return position;
  }
  if (extended && lines.length === 5) return afterEvent(lines, names);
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
  const expression = variable.value.slice(0, suffix.index).trim();
  // Same assigned set for SHOW COUNT and SHOW. The full read-only
  // grammar is available only with an authoritative archive or local
  // movie, never as a fallback for an incomplete native action.
  if (extended && lines.length === 3 && /^INSTANCES\b/i.test(expression)) {
    const rows = parseCountSelection(expression, names, undefined, true, true);
    const span = selectionLimit(suffix[1], suffix[2]);
    if (span && rows && rows.kind !== 'self' && !rows.tally && !rows.group &&
        (rows.rowPosition || rows.times || (rows.kind === 'row' && rows.exclude))) {
      return { query: rows, range: { kind: 'limit', ...span } };
    }
  }
  const query = parseSelection(expression, names) ??
    (extended ? qualifiedRow(expression) : undefined);
  if (
    !query ||
    query.kind === 'self' ||
    query.times ||
    query.labels?.operator ||
    (query.kind === 'row' && query.exclude) ||
    (query.kind === 'all' && query.labels)
  )
    return;
  const signed=suffix[1].startsWith('-') || suffix[2]?.startsWith('-');
  if(signed && (!extended || query.labels || query.group || query.tally ||
     (query.kind==='all' && !/^instances$/i.test(expression)))) {
    // Retain the previously recognised last-row form on legacy reads.
    if(suffix[1]==='-1' && suffix[2]==='-1' && query.kind==='row' &&
       !query.labels && !query.group && !query.tally)
      return {query,range:{kind:'limit',offset:-1,take:1}};
    return;
  }
  const bounds=selectionLimit(suffix[1],suffix[2]);
  if (!bounds) return;
  const {offset,take}=bounds;
  return { query, range: { kind: 'limit', offset, take } };
}
