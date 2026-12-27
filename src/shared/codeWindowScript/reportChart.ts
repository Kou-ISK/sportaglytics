import { binding, linesOf, labelFrequencyQuery, qualifiedRow } from './instanceCount';
import {
  parseCountSelection,
  parseSelection,
  type CountNames,
} from './instanceSelection';
import type { CountSources } from './countColor';
import type { ReportMetric, Measurement, ChartPoint } from './reportMetric';
import { colorOperand } from './textProgram';

type Operation = ReportMetric['operations'][number];

// CHART is an output, never permission to record or execute a button.
// Parse the entire statement, including the optional linked set of clips.
function point(text: string, palette?: CountSources) {
  const start =
    /^chart\s*\(\s*(count\s+)?(\$\w+)\s*,\s*(?:"([^"\\]+)"|'([^'\\]+)')\s*,\s*(color\b.*)$/i.exec(
      text,
    );
  if (!start) return;
  const name = start[3] ?? start[4];
  if (!name.trim() || name.length > 256) return;
  const color = colorOperand('button ' + start[5]);
  if (!color) return;
  const fill =
    'literal' in color.fill
      ? color.fill.literal
      : palette?.color(color.fill.id);
  if (!fill || fill === 'transparent') return;
  const end = /^(?:,\s*(\$\w+)\s*)?\)$/.exec(color.rest);
  if (!end || (end[1] && (!start[1] || end[1] !== start[2]))) return;
  return {
    name,
    fill,
    linked: !!end[1],
    variable: start[2],
    count: !!start[1],
  };
}

// Hudl's column / pie examples pair each selection with its own COUNT.
// The possession example builds two fractions sharing one denominator.
export function parseReportChart(
  source: string,
  palette?: CountSources,
  names?: CountNames,
): ReportMetric | undefined {
  if (source.length > 16384 || !/\bchart\s*\(/i.test(source)) return;
  const lines = linesOf(source);
  if (!lines.length || lines.length > 64) return;
  const operations: Operation[] = [];
  const chart: ChartPoint[] = [];
  const ids = new Set<string>();
  const declare = (line: string) => {
    const v = binding(line);
    if (!v || ids.has(v.name.toLowerCase())) return;
    ids.add(v.name.toLowerCase());
    return v;
  };
  const readMeasure = (
    value: string,
    unit: Measurement['unit'],
  ): number | undefined => {
    // The fourth argument refers to this same selection. COUNT and the
    // evidence player share the predicate. Keep duration formulas narrower.
    const query =
      unit === 'count'
        ? labelFrequencyQuery(value) ?? qualifiedRow(value) ??
          parseCountSelection(value, names, undefined, true, true)
        : parseSelection(value);
    if (
      !query ||
      query.kind === 'self' ||
      (query.kind === 'all' &&
        !query.labels?.operator &&
        !query.group &&
        !query.rowPosition &&
        !query.times &&
        !/^instances$/i.test(value.trim())) ||
      (unit === 'seconds' &&
        (query.kind !== 'row' ||
          query.exclude ||
          query.times ||
          query.labels?.operator))
    )
      return;
    return (
      operations.push({
        kind: 'measure',
        unit,
        query,
        ...(unit === 'seconds' ? { instanceDuration: true } : {}),
      }) - 1
    );
  };
  if (lines.length === 9) {
    const a = declare(lines[0]),
      b = declare(lines[1]),
      total = declare(lines[2]);
    if (!a || !b || !total) return;
    const sum = /^(\$\w+)\s*\+\s*(\$\w+)$/.exec(total.value);
    if (sum?.[1] !== a.name || sum[2] !== b.name) return;
    for (const selection of [a, b]) {
      const span = /^length\s+instances\s+and\s+(.+)$/i.exec(selection.value);
      if (!span || readMeasure(span[1], 'seconds') === undefined) return;
    }
    const left = operations[0],
      right = operations[1];
    if (
      left.kind !== 'measure' ||
      right.kind !== 'measure' ||
      !left.query.labels ||
      left.query.labels.left !== right.query.labels?.left ||
      left.query.row === right.query.row
    )
      return;
    operations.push({ kind: 'sum', unit: 'seconds', left: 0, right: 1 });
    for (const [i, operand] of [a, b].entries()) {
      const ratio = declare(lines[3 + i * 2]),
        rounded = declare(lines[4 + i * 2]);
      const output = point(lines[7 + i], palette);
      if (
        !ratio ||
        !rounded ||
        !output ||
        output.count ||
        output.variable !== rounded.name
      )
        return;
      const quotient = /^(\$\w+)\s*\/\s*(\$\w+)\s*\*\s*100$/.exec(ratio.value);
      const round = /^round\s*\(\s*(\$\w+)\s*,\s*([0-3])\s*\)$/i.exec(
        rounded.value,
      );
      if (
        quotient?.[1] !== operand.name ||
        quotient[2] !== total.name ||
        round?.[1] !== ratio.name
      )
        return;
      const fraction =
        operations.push({ kind: 'divide', unit: 'ratio', left: i, right: 2 }) -
        1;
      const scaled =
        operations.push({ kind: 'percent', unit: 'percent', input: fraction }) -
        1;
      const index =
        operations.push({
          kind: 'round',
          unit: 'percent',
          input: scaled,
          digits: Number(round[2]),
        }) - 1;
      chart.push({ name: output.name, fill: output.fill, index });
    }
  } else {
    if (lines.length % 2) return;
    // A series must consume one earlier selection. Keep operands in display
    // order even if all bindings precede the CHART statements.
    const available = new Map<string, string>();
    for (const line of lines) {
      const v = declare(line);
      if (v) {
        available.set(v.name, v.value);
        continue;
      }
      const output = point(line, palette);
      if (!output?.count) return;
      const value = available.get(output.variable);
      if (!value) return;
      available.delete(output.variable);
      const index = readMeasure(value, 'count');
      if (index === undefined) return;
      chart.push({
        name: output.name,
        fill: output.fill,
        index,
        ...(output.linked ? { linked: true } : {}),
      });
    }
    if (available.size || !chart.length) return;
  }
  return { operations, chart };
}
