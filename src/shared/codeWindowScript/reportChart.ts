import { qualifiedNames } from './qualifiedNames';
import {
  binding,
  bindNames,
  namedRowSelection,
  linesOf,
  labelFrequencyQuery,
  qualifiedRow,
} from './instanceCount';
import { parseCountSelection, type CountNames } from './instanceSelection';
import { durationShares } from './durationShare';
import type { CountSources } from './countColor';
import type { ReportMetric, ChartPoint } from './reportMetric';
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

// The published CHART examples use paired typographic quotes for both
// the row and the series name. Handle only complete tokens in this
// read-only grammar. Never rewrite text inside another string.
function chartLines(source: string) {
  const result: string[] = [];
  for (const line of linesOf(source)) {
    let end = '';
    let text = '';
    for (const ch of line) {
      if (end) {
        if (ch === end) {
          text += end === '”' ? '"' : end;
          end = '';
        } else {
          if (end === '”' && /[“"\\\x00-\x1f]/.test(ch)) return;
          text += ch;
        }
      } else if (ch === '”') return;
      else {
        if (ch === '"' || ch === "'") end = ch;
        if (ch === '“') end = '”';
        text += ch === '“' ? '"' : ch;
      }
    }
    if (end) return;
    result.push(text);
  }
  return result;
}

// Hudl's column / pie examples pair each selection with its own COUNT.
// A possession series uses one explicit common denominator.
export function parseReportChart(
  source: string,
  palette?: CountSources,
  names?: CountNames,
): ReportMetric | undefined {
  if (source.length > 16384 || !/\bchart\s*\(/i.test(source)) return;
  const lines = chartLines(source);
  if (!lines?.length || lines.length > 64) return;
  const operations: Operation[] = [];
  const chart: ChartPoint[] = [];
  const ids = new Set<string>();
  const declare = (line: string) => {
    const v = binding(line);
    if (!v || ids.has(v.name.toLowerCase())) return;
    ids.add(v.name.toLowerCase());
    return v;
  };
  // Only leading immutable title declarations, each consumed as a
  // row or qualified label. A declaration may be reused in several series, never as footage.
  const declarations: string[] = [];
  // A label ID followed by WHERE is a selection, not a title declaration.
  while (lines.length && bindNames([lines[0]])) {
    const line = lines.shift()!;
    if (!declare(line)) return;
    declarations.push(line);
  }
  const aliases = bindNames(declarations);
  if (!aliases || !lines.length) return;
  const used = new Set<string>();
  if (lines.length % 2) {
    const size = (lines.length - 1) / 4;
    if (!Number.isInteger(size)) return;
    const result = durationShares(
      lines.slice(0, -size),
      'chart',
      names,
      aliases,
    );
    if (!result || result.outputs.length !== size) return;
    // Bind by variable, not declaration position. CHART statements supply
    // display order, and each rounded measurement must be consumed once.
    const remaining = new Map(
      result.outputs.map((term) => [term.name, term.index]),
    );
    for (let i = 0; i < size; i++) {
      const output = point(lines[lines.length - size + i], palette);
      if (!output || output.count) return;
      const index = remaining.get(output.variable);
      if (index === undefined) return;
      remaining.delete(output.variable);
      chart.push({ name: output.name, fill: output.fill, index });
    }
    return { operations: result.operations, chart };
  } else {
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
      if (!output) return;
      const value = available.get(output.variable);
      if (!value) return;
      available.delete(output.variable);
      // A scalar COUNT supplies only a height, never a linked set.
      const scalar = /^count\s+(.+)$/i.exec(value);
      if (!!scalar === output.count) return;
      const selection = scalar?.[1] ?? value;
      const query =
        qualifiedNames(selection, names, aliases, used) ??
        namedRowSelection(selection, names, aliases, used) ??
        labelFrequencyQuery(selection) ??
        qualifiedRow(selection) ??
        parseCountSelection(selection, names, undefined, true, true);
      if (
        !query ||
        query.kind === 'self' ||
        (query.kind === 'all' &&
          !query.labels?.operator &&
          !query.group &&
          !query.rowPosition &&
          !query.times &&
          !/^instances$/i.test(selection.trim()))
      )
        return;
      const index =
        operations.push({ kind: 'measure', unit: 'count', query }) - 1;
      chart.push({
        name: output.name,
        fill: output.fill,
        index,
        ...(output.linked ? { linked: true } : {}),
      });
    }
    if (available.size || !chart.length || used.size !== aliases.size) return;
  }
  return { operations, chart };
}
