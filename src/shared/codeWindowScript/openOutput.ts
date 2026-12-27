import { qualifiedRow } from './instanceCount';
import {
  validNamedCount,
  validNamedSelection,
  type NamedCount,
} from '../timeline/namedCounts';

type Guard = { whenOpen?: string; negated?: true };
export type OpenOutput =
  | ({ kind: 'filteredAll'; selection: Omit<NamedCount, 'timelines'> } & Guard)
  | ({ kind: 'named'; request: NamedCount } & Guard)
  | { kind: 'open'; name: string; output: string; negated?: true }
  | ({ kind: 'fromAll'; row?: string } & Guard);

// OPEN and NOT OPEN refer only to the player's loaded timelines.
// Unknown availability must not become a successful negative test.
export function matchesOpenGuard(
  guard: OpenOutput,
  names?: readonly string[],
): boolean | undefined {
  const title = guard.kind === 'open' ? guard.name : guard.whenOpen;
  if (!title) return true;
  if (
    !names?.length ||
    names.length > 256 ||
    new Set(names).size !== names.length ||
    names.some((name) => !name.trim())
  )
    return;
  return names.includes(title) !== !!guard.negated;
}

export function guardedShow(
  line: string,
): { condition: Guard & { whenOpen: string }; expression: string } | undefined {
  const match =
    /^IF\s*\(\s*"([^"\\\x00-\x1f]{1,256})"\s+(NOT\s+)?OPEN\s*,\s*SHOW\s+(.+?)\s*\)$/i.exec(
      line,
    );
  if (!match || match[1].trim() !== match[1]) return;
  return {
    condition: { whenOpen: match[1], ...(match[2] ? { negated: true } : {}) },
    expression: match[3],
  };
}

// Expand ALL on the receiving player's current list only. The wire
// protocol still names every timeline. Never truncate an over-limit set
// or reuse a result after the visible list changed.
export function timelineCountRequest(
  range: Extract<OpenOutput, { kind: 'named' | 'filteredAll' }>,
  names?: string[],
): NamedCount | undefined {
  if (!matchesOpenGuard(range, names)) return;
  if (range.kind === 'named') {
    // A negative guard cannot make a closed timeline readable.
    if (
      range.negated &&
      !range.request.timelines.every((name) => names?.includes(name))
    )
      return;
    return range.request;
  }
  const request = { ...range.selection, timelines: names };
  return validNamedCount(request) ? request : undefined;
}

export function readOpenOutput(line: string): OpenOutput | undefined {
  // Preserve the pre-existing literal OPEN form in older layouts.
  const open = /^IF\s*\(\s*"([^"]+)"\s+OPEN\s*,\s*SHOW\s+"([^"]+)"\s*\)$/i.exec(
    line,
  );
  if (open && open[1].trim())
    return { kind: 'open', name: open[1], output: open[2] };
  const guard = guardedShow(line);
  if (guard) {
    const output = /^"([^"\\\x00-\x1f]+)"$/.exec(guard.expression);
    if (output) {
      return {
        kind: 'open',
        name: guard.condition.whenOpen,
        output: output[1],
        ...(guard.condition.negated ? { negated: true } : {}),
      };
    }
    if (!/^COUNT\s+/i.test(guard.expression)) return;
    const count = readOpenOutput('SHOW ' + guard.expression);
    if (count && count.kind !== 'open') return { ...count, ...guard.condition };
    return;
  }
  // FROM, second glossary example. Parse literal timeline names, including
  // commas inside quotes. Never interpret names as paths or expressions.
  const all =
    /^SHOW\s+COUNT\s+INSTANCES\s+FROM\s+ALL\s+TIMELINES(?:\s+WHERE\s+ROW\s*=\s*"([^"]+)")?$/i.exec(
      line,
    );
  if (all && (all[1] === undefined || all[1].trim()))
    return { kind: 'fromAll', row: all[1] };
  const from =
    /^SHOW\s+COUNT\s+(\S(?:.*?\S)?)\s+FROM\s+(ALL\s+TIMELINES|(?:"[^"\\]+"\s*,\s*)*"[^"\\]+")\s+(WHERE\s+ROW\s*=\s*"([^"\\]+)")$/i.exec(
      line,
    );
  if (from) {
    const timelines = [...from[2].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    const request: Omit<NamedCount, 'timelines'> = { row: from[4] };
    const label = /^"([^"\\]+)"$/.exec(from[1]);
    if (label) request.label = label[1];
    else if (!/^INSTANCES$/i.test(from[1])) {
      // Only the original two literal fragments are parsed. Resolved
      // titles and outputs never become executable source.
      const query = qualifiedRow(from[1] + ' ' + from[3]);
      if (query?.kind !== 'row' || query.row !== request.row || query.labels)
        return;
      if (query.tally?.kind === 'intersection')
        request.pairs = query.tally.pairs;
      else if (query.group?.value)
        request.pairs = [{ group: query.group.name, name: query.group.value }];
      else return;
    }
    if (!timelines.length) {
      if (validNamedSelection(request))
        return { kind: 'filteredAll', selection: request };
      return;
    }
    const target = { ...request, timelines };
    if (validNamedCount(target)) return { kind: 'named', request: target };
    return;
  }
}
