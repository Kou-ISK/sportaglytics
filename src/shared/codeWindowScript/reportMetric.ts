import type { CountColor } from './countColor';
import { binding, linesOf, type InstanceCount } from './instanceCount';
import { parseCountSelection, parseSelection, type CountNames } from './instanceSelection';

type Unit = 'count' | 'seconds' | 'ratio' | 'percent';
export type Measurement = {
  kind: 'measure';
  instanceDuration?: true;
  unit: 'seconds' | 'count';
  query:
    | Extract<InstanceCount, { kind: 'row' }>
    | (Extract<InstanceCount, { kind: 'all' }> & {
        row?: never;
        exclude?: never;
      });
};
type Operation =
  | Measurement
  | { kind: 'sum' | 'divide'; unit: Unit; left: number; right: number }
  | { kind: 'percent'; unit: 'percent'; input: number }
  | { kind: 'round'; unit: Unit; input: number; digits: number };
export type ChartPoint = {
  linked?: true;
  name: string;
  fill: string;
  index: number;
};
export type ReportMetric = {
  operations: readonly Operation[];
  countColor?: CountColor;
  chart?: readonly ChartPoint[];
  format?: { kind: 'timer' | 'timer2'; digits: number };
};

// Hudl LENGTH examples 1 and 2. The binding can hold a row selection
// or a measured label duration. Neither is a general-purpose variable.
function boundLength(
  lines: string[],
  names: CountNames,
): ReportMetric | undefined {
  if (lines.length !== 2) return;
  const entry = binding(lines[0]);
  if (!entry) return;
  const show = /^SHOW[ \t]+(?:(LENGTH)[ \t]+)?(\$\w+)$/i.exec(lines[1]);
  if (!show || show[2] !== entry.name) return;
  const label = /^LENGTH[ \t]+(.+)$/i.exec(entry.value);
  if (Boolean(show[1]) === Boolean(label)) return;
  const query = parseSelection(label ? label[1] : entry.value, names);
  if (
    query?.kind !== 'row' ||
    query.exclude ||
    query.times ||
    query.labels?.operator ||
    Boolean(query.labels) !== Boolean(label)
  )
    return;
  return { operations: [{ kind: 'measure', unit: 'seconds', query }] };
}

/** Compile just the documented straight-line calculation forms. Operands
 * are indexes of earlier numeric results. No dynamic lookup or recursion. */
export function parseReportMetric(
  source: string,
  names: CountNames,
  sets = true,
): ReportMetric | undefined {
  const lines = linesOf(source);
  if (!lines.length || lines.length > 32) return;
  const length = boundLength(lines, names);
  if (length) return length;
  // Some duration displays end with a second SHOW for the same clips.
  // Never route a mismatched row, or silently drop an extra command.
  const movie = /^SHOW[ \t]+(INSTANCES[ \t]+WHERE[ \t]+.+)$/i.exec(
    lines[lines.length - 1],
  );
  if (movie) lines.pop();
  if (!lines.length) return;
  const show = /^SHOW[ \t]+(.+)$/i.exec(lines.pop()!);
  if (!show) return;
  const slots = new Map<string, number>();
  const operations: Operation[] = [];
  const unused = new Set<number>();
  const emit = (op: Operation): number => {
    const index = operations.push(op) - 1;
    unused.add(index);
    return index;
  };
  const read = (name: string): number | undefined => {
    const index = slots.get(name);
    if (index !== undefined) unused.delete(index);
    return index;
  };
  const calculate = (expression: string): number | undefined => {
    const measure = /^(LENGTH|COUNT)[ \t]+(.+)$/i.exec(expression);
    if (measure) {
      const seconds = measure[1].toUpperCase() === 'LENGTH';
      // Keep duration and ID expressions on their previous grammar. Only
      // COUNT may compose complete literal label sets and GROUP filters.
      const query = parseSelection(measure[2], names) ??
        (!seconds && sets ? parseCountSelection(measure[2]) : undefined);
      if (query?.labels?.operator === 'not') return;
      if (query?.kind !== 'row' || (seconds && query.labels)) return;
      return emit({
        kind: 'measure',
        unit: seconds ? 'seconds' : 'count',
        query,
      });
    }
    const result = /^\(([^()]+)\)$/.exec(expression)?.[1].trim() ?? expression;
    const scaled = /^(\$\w+)[ \t]*\*[ \t]*100$/.exec(result);
    if (scaled) {
      const input = read(scaled[1]);
      if (input === undefined || operations[input].unit !== 'ratio') return;
      return emit({ kind: 'percent', input, unit: 'percent' });
    }
    const binary = /^(\$\w+)[ \t]*([+/])[ \t]*(\$\w+)$/.exec(result);
    if (!binary) return read(result);
    const left = read(binary[1]);
    const right = read(binary[3]);
    if (left === undefined || right === undefined) return;
    const a = operations[left].unit;
    const b = operations[right].unit;
    if (a !== 'seconds' && a !== 'count') return;
    if (binary[2] === '+')
      return a === b ? emit({ kind: 'sum', unit: a, left, right }) : undefined;
    if (a === b) return emit({ kind: 'divide', unit: 'ratio', left, right });
    if (a === 'seconds' && b === 'count')
      return emit({ kind: 'divide', unit: 'seconds', left, right });
  };
  const numeric = (expression: string): number | undefined => {
    const rounded = /^ROUND[ \t]*\((.+),[ \t]*([0-3])[ \t]*\)$/i.exec(
      expression,
    );
    if (!rounded) return calculate(expression);
    const input = calculate(rounded[1].trim());
    if (input !== undefined) {
      unused.delete(input);
      return emit({
        kind: 'round',
        unit: operations[input].unit,
        input,
        digits: Number(rounded[2]),
      });
    }
  };
  for (const line of lines) {
    const entry = binding(line);
    if (!entry || slots.has(entry.name)) return;
    const index = numeric(entry.value);
    if (index === undefined) return;
    slots.set(entry.name, index);
  }
  const timer = /^(TIMER2?)[ \t]*\((\s*\$\w+\s*),[ \t]*([0-3])[ \t]*\)$/i.exec(
    show[1],
  );
  const index = timer ? read(timer[2].trim()) : numeric(show[1]);
  if (index === undefined || index !== operations.length - 1) return;
  unused.delete(index);
  if (unused.size || !operations.length) return;
  const last = operations[index];
  if (movie) {
    const selection = parseSelection(movie[1], names);
    const terms = operations.filter((op) => op.kind === 'measure');
    if (
      !selection ||
      terms.length !== 1 ||
      terms[0].kind !== 'measure' ||
      terms[0].unit !== 'seconds' ||
      JSON.stringify(terms[0].query) !== JSON.stringify(selection)
    )
      return;
  }
  if (timer) {
    if (last.unit !== 'seconds') return;
    return {
      operations,
      format: {
        kind: timer[1].toUpperCase() === 'TIMER2' ? 'timer2' : 'timer',
        digits: Number(timer[3]),
      },
    };
  }
  // An existing count-only Code stays on its original recording route.
  if (last.kind === 'measure' && last.unit === 'count') return;
  return { operations };
}
