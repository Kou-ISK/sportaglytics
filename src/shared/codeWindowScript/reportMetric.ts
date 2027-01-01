import { durationReadout } from './durationShare';
import { absoluteLiteral, convertedInteger, integerCaption, scalar } from './reportNumbers';
import type { CountColor } from './countColor';
import { qualifiedNames } from './qualifiedNames';
import { bindNames, namedRowSelection, binding, linesOf, qualifiedRow, type InstanceCount } from './instanceCount';
import {
  parseCountSelection,
  parseSelection,
  type CountNames,
} from './instanceSelection';

type Unit = 'number' | 'count' | 'seconds' | 'ratio' | 'percent';
export type Measurement = {
  kind: 'measure';
  instanceDuration?: true;
  statistic?: 'start' | 'end' | 'overlap';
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
  | { kind: 'literal'; unit: 'number'; value: number }
  | { kind: 'abs'; unit: Unit; input: number }
  | { kind: 'floor' | 'ceiling'; unit: Unit; input: number; digits: number }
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
  fixedDigits?: number;
  textSuffix?: string;
  spaceBeforePercent?: true;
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
  extended = sets,
): ReportMetric | undefined {
  const lines = linesOf(source);
  if (!lines.length || lines.length > 32) return;
  if (extended && sets) {
    const share = durationReadout(lines, names);
    if (share) return share;
  }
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
  if (extended && sets && !movie && !lines.length) {
    const value = convertedInteger(show[1]);
    if (value !== undefined)
      return { operations: [{kind: 'literal', unit: 'number', value}] };
  }
  // Leading title aliases can feed more than one COUNT. They are never
  // numbers, durations, arbitrary references, or a movie authorization.
  const declarations: string[] = [];
  if (extended && sets && !movie) {
    while (lines.length && bindNames([lines[0]])) declarations.push(lines.shift()!);
  }
  const aliases = bindNames(declarations);
  if (!aliases) return;
  const aliasKeys = new Set([...aliases.keys()].map(key => key.toUpperCase()));
  const usedTitles = new Set<string>();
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
    const temporal =
      extended && /^(START|END|OVERLAP_LENGTH)[ \t]+(.+)$/i.exec(expression);
    if (temporal) {
      const query = parseSelection(temporal[2], names);
      if (
        !query ||
        query.kind === 'self' ||
        query.times ||
        query.labels?.operator ||
        (query.kind === 'row' && query.exclude)
      )
        return;
      const command = temporal[1].toUpperCase();
      if (
        command === 'OVERLAP_LENGTH' &&
        (query.kind !== 'all' || query.labels)
      )
        return;
      return emit({
        kind: 'measure',
        unit: 'seconds',
        statistic:
          command === 'START' ? 'start' : command === 'END' ? 'end' : 'overlap',
        query,
      });
    }
    if (extended) {
      const percent =
        /^\([ \t]*(\$\w+)[ \t]*\/[ \t]*(\$\w+)[ \t]*\)[ \t]*\*[ \t]*100$/.exec(
          expression,
        );
      if (percent) {
        const ratio = calculate(percent[1] + '/' + percent[2]);
        if (ratio === undefined || operations[ratio].unit !== 'ratio') return;
        unused.delete(ratio);
        return emit({ kind: 'percent', input: ratio, unit: 'percent' });
      }
    }
    const measure = /^(LENGTH|COUNT)[ \t]+(.+)$/i.exec(expression);
    if (measure) {
      const seconds = measure[1].toUpperCase() === 'LENGTH';
      // Keep duration and ID expressions on their previous grammar. Only
      // COUNT may compose complete literal sets. Group/value pairs only
      // extend read-only arithmetic, never duration or recording scripts.
      const query =
        parseSelection(measure[2], names) ??
        (!seconds && sets ? parseCountSelection(measure[2]) : undefined) ??
        (!seconds && sets && extended ? qualifiedRow(measure[2])
          ?? qualifiedNames(measure[2], names, aliases, usedTitles)
          ?? namedRowSelection(measure[2], names, aliases, usedTitles) : undefined);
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
  const operand = (text: string): number | undefined => {
    const literal = scalar(text);
    return literal === undefined
      ? calculate(text)
      : emit({ kind: 'literal', unit: 'number', value: literal });
  };
  let fixedDigits: number | undefined;
  const numeric = (expression: string): number | undefined => {
    if (extended) {
      const abs = /^ABS[ \t]*\(([^()]+)\)$/i.exec(expression);
      if (abs) {
        const text = abs[1].trim();
        const constant = absoluteLiteral(text);
        if (constant !== undefined)
          return emit({ kind: 'literal', unit: 'number', value: constant });
        const input = calculate(text);
        if (input === undefined) return;
        unused.delete(input);
        return emit({ kind: 'abs', unit: operations[input].unit, input });
      }
      const directed =
        /^(FLOOR|CEILING|DECIMAL)[ \t]*\((.+),[ \t]*(-?[0-6])[ \t]*\)$/i.exec(
          expression,
        );
      if (directed) {
        const input = operand(directed[2].trim());
        if (input === undefined) return;
        unused.delete(input);
        const digits = Number(directed[3]);
        const command = directed[1].toUpperCase();
        if (command === 'DECIMAL') fixedDigits = Math.max(digits, 0);
        return emit({
          kind: command === 'CEILING' ? 'ceiling' : 'floor',
          unit: operations[input].unit,
          input,
          digits,
        });
      }
    }
    const rounded = /^ROUND[ \t]*\((.+),[ \t]*([0-3])[ \t]*\)$/i.exec(
      expression,
    );
    if (!rounded) return calculate(expression);
    const input = (extended ? operand : calculate)(rounded[1].trim());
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
    if (!entry || aliasKeys.has(entry.name.toUpperCase()) || slots.has(entry.name) || fixedDigits !== undefined) return;
    const suffix =
      extended && /^(ROUND[ \t]*\(.+\))[ \t]*\+[ \t]*"%"$/i.exec(entry.value);
    const index = numeric(suffix ? suffix[1] : entry.value);
    if (suffix && (index === undefined || operations[index].unit !== 'percent'))
      return;
    if (suffix && (line !== lines[lines.length - 1] || show[1] !== entry.name)) return;
    if (index === undefined) return;
    slots.set(entry.name, index);
  }
  const timer = /^(TIMER2?)[ \t]*\((\s*\$\w+\s*),[ \t]*([0-3])[ \t]*\)$/i.exec(
    show[1],
  );
  if (fixedDigits !== undefined && !slots.has(show[1])) return;
  // STRING example 2 converts the parenthesized number before the
  // final concatenation. A formatted value cannot become an operand.
  const text = extended && sets && !movie
    ? integerCaption(show[1])
    : undefined;
  const index = timer ? read(timer[2].trim())
    : text?.literal !== undefined
      ? emit({ kind: 'literal', unit: 'number', value: text.literal })
      : numeric(text?.expression ?? show[1]);
  if (index === undefined || index !== operations.length - 1) return;
  unused.delete(index);
  if (unused.size || !operations.length || usedTitles.size !== aliases.size) return;
  const last = operations[index];
  if (text) {
    if (last.unit !== 'count' && text.literal === undefined) return;
    return { operations, textSuffix: text.suffix };
  }
  if (fixedDigits !== undefined && timer) return;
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
  return fixedDigits === undefined
    ? { operations }
    : { operations, fixedDigits };
}
