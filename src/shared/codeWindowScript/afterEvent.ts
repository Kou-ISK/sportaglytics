import { binding } from './literalBinding';
import { parseSelection, type CountNames } from './instanceSelection';
import type { ReportSlice } from './reportSlice';

// Hudl Show All Events. Keep both endpoint variables bound to this
// selection. Quoted operators (including a literal row title) are data.
export function afterEvent(
  lines: string[],
  names: CountNames,
): ReportSlice | undefined {
  if (lines.length !== 5) return;
  const [start, end, events] = lines.slice(0, 3).map(binding);
  if (
    !start ||
    !end ||
    !events ||
    new Set([start, end, events].map((v) => v.name.toUpperCase())).size !== 3
  )
    return;
  if (
    /^show\s+count\s+(\$\w+)$/i.exec(lines[3])?.[1] !== events.name ||
    /^show\s+(\$\w+)$/i.exec(lines[4])?.[1] !== events.name
  )
    return;

  const latest = /^end\s+(\S.*?\S)\s+limit\s+-1\s*,\s*1$/i.exec(start.value);
  if (!latest) return;
  const anchor = parseSelection(latest[1], names);
  if (
    anchor?.kind !== 'row' ||
    anchor.exclude ||
    anchor.times ||
    !anchor.labels ||
    anchor.labels.operator
  )
    return;
  const span = /^(\$\w+)\s*\+\s*(\d+(?:\.\d+)?)$/.exec(end.value);
  if (!span || span[1] !== start.name) return;
  const seconds = Number(span[2]);
  if (!(seconds > 0) || seconds > Number.MAX_SAFE_INTEGER) return;

  const bounds =
    /\sand\s+start\s+time\s*>\s*(\$\w+)\s+and\s+end\s+time\s*<\s*(\$\w+)$/i.exec(
      events.value,
    );
  if (!bounds || bounds[1] !== start.name || bounds[2] !== end.name) return;
  const set = /^\((.+)\)(\s+where\s+row\s*!=.+)$/i.exec(
    events.value.slice(0, bounds.index),
  );
  if (!set) return;
  const query = parseSelection(set[1] + set[2], names);
  if (
    query?.kind !== 'row' ||
    !query.exclude ||
    query.times ||
    query.labels?.operator !== 'or'
  )
    return;
  return { query, range: { kind: 'afterEvent', anchor, seconds } };
}
