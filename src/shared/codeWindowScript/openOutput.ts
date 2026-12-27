import { qualifiedRow } from './instanceCount';
import { validNamedCount, validNamedSelection, type NamedCount } from '../timeline/namedCounts';

export type OpenOutput =
  | { kind: 'filteredAll'; selection: Omit<NamedCount, 'timelines'>; whenOpen?: string }
  | { kind: 'named'; request: NamedCount; whenOpen?: string }
  | { kind: 'open'; name: string; output: string }
  | { kind: 'fromAll'; row?: string; whenOpen?: string };

// Expand ALL on the receiving player's current list only. The wire
// protocol still names every timeline. Never truncate an over-limit set
// or reuse a result after the visible list changed.
export function timelineCountRequest(
  range: Extract<OpenOutput, {kind:'named' | 'filteredAll'}>,
  names?: string[],
): NamedCount | undefined {
  if (range.whenOpen && !names?.includes(range.whenOpen)) return;
  if (range.kind === 'named') return range.request;
  const request = { ...range.selection, timelines: names };
  return validNamedCount(request) ? request : undefined;
}

export function readOpenOutput(line: string): OpenOutput | undefined {
  // A literal OPEN guard may protect a whole read-only count. Never
  // evaluate a nested IF, a command from a variable or a second branch.
  const guard = /^IF\s*\(\s*"([^"\\\x00-\x1f]{1,256})"\s+OPEN\s*,\s*(SHOW\s+COUNT\s+.+?)\s*\)$/i.exec(line);
  if (guard && guard[1].trim() === guard[1]) {
    const count = readOpenOutput(guard[2]);
    if (count && count.kind !== 'open')
      return { ...count, whenOpen: guard[1] };
    return;
  }
  // FROM, second glossary example. Parse literal timeline names, including
  // commas inside quotes. Never interpret names as paths or expressions.
  const all = /^SHOW\s+COUNT\s+INSTANCES\s+FROM\s+ALL\s+TIMELINES(?:\s+WHERE\s+ROW\s*=\s*"([^"]+)")?$/i.exec(line);
  if (all && (all[1] === undefined || all[1].trim())) return {kind:'fromAll',row:all[1]};
  const from = /^SHOW\s+COUNT\s+(\S(?:.*?\S)?)\s+FROM\s+(ALL\s+TIMELINES|(?:"[^"\\]+"\s*,\s*)*"[^"\\]+")\s+(WHERE\s+ROW\s*=\s*"([^"\\]+)")$/i.exec(line);
  if (from) {
    const timelines = [...from[2].matchAll(/"([^"]+)"/g)].map(m => m[1]);
    const request: Omit<NamedCount, 'timelines'> = {row: from[4]};
    const label = /^"([^"\\]+)"$/.exec(from[1]);
    if (label) request.label = label[1];
    else if (!/^INSTANCES$/i.test(from[1])) {
      // Only the original two literal fragments are parsed. Resolved
      // titles and outputs never become executable source.
      const query = qualifiedRow(from[1] + ' ' + from[3]);
      if (query?.kind !== 'row' || query.row !== request.row || query.labels) return;
      if (query.tally?.kind === 'intersection') request.pairs = query.tally.pairs;
      else if (query.group?.value)
        request.pairs = [{ group: query.group.name, name: query.group.value }];
      else return;
    }
    if (!timelines.length) {
      if (validNamedSelection(request)) return { kind: 'filteredAll', selection: request };
      return;
    }
    const target = { ...request, timelines };
    if (validNamedCount(target)) return {kind: 'named', request: target};
    return;
  }
  const open = /^IF\s*\(\s*"([^"]+)"\s+OPEN\s*,\s*SHOW\s+"([^"]+)"\s*\)$/i.exec(line);
  if (open && open[1].trim()) return {kind:'open',name:open[1],output:open[2]};
}
