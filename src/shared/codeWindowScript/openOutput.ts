import { boundPairs } from './qualifiedNames';
import { binding, bindNames, nameOperand, qualifiedRow } from './instanceCount';
import type { CountNames } from './instanceSelection';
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

// Bind a saved row or label only AFTER validating the complete grammar.
// Titles are data. They never introduce new tokens, timeline names or OPEN.
export function boundFromOutput(
  lines: string[],
  names: CountNames,
): OpenOutput | undefined {
  if (!lines.length || lines.length > 5) return;
  const last = lines[lines.length - 1];
  const guard = guardedShow(last);
  const show = guard?.expression ?? /^SHOW[ \t]+(.+)$/i.exec(last)?.[1];
  if (!show) return;
  const variable = /^\$[A-Za-z]\w*$/.test(show);
  const assignment =
    variable && lines.length >= 2
      ? binding(lines[lines.length - 2])
      : undefined;
  if (variable && assignment?.name !== show) return;
  const expression = assignment?.value ?? show;
  if (!/^COUNT\s+.+\s+FROM\s+/i.test(expression)) return;
  const aliases = bindNames(
    lines.slice(0, assignment ? -2 : -1),
    assignment?.name,
  );
  if (!aliases) return;
  // Keep timeline selection confined to literal names. Only the row and
  // label slots accept static IDs. Never splice a resolved title into FROM.
  const pair = /^COUNT\s+(.+?)\s+FROM\s+(ALL\s+TIMELINES|(?:"[^"\\]+"\s*,\s*)*"[^"\\]+")\s+(WHERE\s+ROW\s*=.+)$/i.exec(expression);
  if (pair) {
    const selection = boundPairs(pair[1] + ' ' + pair[3], names, aliases);
    if (selection) {
      if (selection.label || !validNamedSelection(selection)) return;
      const timelines = [...pair[2].matchAll(/"([^"]+)"/g)].map(m => m[1]);
      if (!timelines.length) return {kind:'filteredAll', selection, ...guard?.condition};
      const request = { ...selection, timelines };
      return validNamedCount(request) ? {kind:'named', request, ...guard?.condition} : undefined;
    }
  }
  const used = new Set<string>();
  const resolve = (token: string, role: 'label' | 'row') => {
    const id = token.startsWith('$') ? aliases.get(token) : nameOperand(token);
    if (!id || (names.aliasIds && !names.aliasIds.has(id))) return;
    if (token.startsWith('$')) used.add(token);
    const value = names[role].get(id);
    return value && validNamedSelection({ row: value }) ? value : undefined;
  };
  const end =
    /\bWHERE\s+ROW\s*=\s*(#'[^'\\]+'|#"[^"\\]+"|\$[A-Za-z]\w*)$/i.exec(
      expression,
    );
  const start =
    /^COUNT\s+(#'[^'\\]+'|#"[^"\\]+"|\$[A-Za-z]\w*)\s+FROM\s+/i.exec(
      expression,
    );
  if (!start && !end) return;
  const row = end && resolve(end[1], 'row');
  const label = start && resolve(start[1], 'label');
  if ((end && !row) || (start && !label) || used.size !== aliases.size) return;
  let template = end
    ? expression.slice(0, -end[1].length) + '"Row"'
    : expression;
  if (start) template = 'COUNT "Label" FROM ' + template.slice(start[0].length);
  const parsed = readOpenOutput('SHOW ' + template);
  if (!parsed || parsed.kind === 'open') return;
  const condition = guard?.condition;
  if (parsed.kind === 'fromAll')
    return { ...parsed, ...condition, row: row || parsed.row };
  const values = { ...(row && { row }), ...(label && { label }) };
  return parsed.kind === 'named'
    ? { ...parsed, ...condition, request: { ...parsed.request, ...values } }
    : {
        ...parsed,
        ...condition,
        selection: { ...parsed.selection, ...values },
      };
}
