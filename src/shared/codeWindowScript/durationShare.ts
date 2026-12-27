import { binding } from './literalBinding';
import { parseSelection } from './instanceSelection';
import type { ReportMetric } from './reportMetric';

type Operation = ReportMetric['operations'][number];
type Shares = {
  operations: Operation[];
  outputs: { name: string; index: number }[];
};

// Hudl "Calculate % of Possession with Chart". The same measurements
// drive an Inactive readout and its chart. Consume every declaration;
// never substitute label text into an expression or infer the denominator.
export function durationShares(
  lines: readonly string[],
  mode: 'chart' | 'scalar',
): Shares | undefined {
  const size = mode === 'chart' ? (lines.length - 1) / 3 : lines.length - 3;
  if (!Number.isInteger(size) || size < 2 || size > 15) return;
  const ids = new Set<string>();
  function declare(line: string) {
    const v = binding(line);
    if (!v || ids.has(v.name.toLowerCase())) return;
    ids.add(v.name.toLowerCase());
    return v;
  }
  const operations: Operation[] = [];
  const rows = new Set<string>();
  const inputs: string[] = [];
  let period: string | undefined;
  for (let i = 0; i < size; i++) {
    const v = declare(lines[i]);
    if (!v) return;
    const source = /^length\s+instances\s+(?:(and)\s+)?(.+)$/i.exec(v.value);
    if (!source) return;
    const query = parseSelection(
      source[1] ? source[2] : 'instances ' + source[2],
    );
    if (
      query?.kind !== 'row' ||
      query.exclude ||
      query.times ||
      query.labels?.operator ||
      !!query.labels !== !!source[1] ||
      rows.has(query.row) ||
      (i > 0 && period !== query.labels?.left)
    )
      return;
    period = query.labels?.left;
    rows.add(query.row);
    inputs.push(v.name);
    operations.push({
      kind: 'measure',
      unit: 'seconds',
      instanceDuration: true,
      query,
    });
  }
  const total = declare(lines[size]);
  if (!total) return;
  const terms = total.value.split(/\s*\+\s*/);
  if (terms.length !== size || terms.some((term, i) => term !== inputs[i]))
    return;
  let denominator = 0;
  for (let i = 1; i < size; i++) {
    denominator =
      operations.push({
        kind: 'sum',
        unit: 'seconds',
        left: denominator,
        right: i,
      }) - 1;
  }
  const outputs: Shares['outputs'] = [];
  for (let i = size + 1; i < lines.length; i += 2) {
    const ratio = declare(lines[i]);
    const rounded = declare(lines[i + 1]);
    if (!ratio || !rounded) return;
    const div = /^(\$\w+)\s*\/\s*(\$\w+)\s*\*\s*100$/.exec(ratio.value);
    const round = /^round\s*\(\s*(\$\w+)\s*,\s*([0-3])\s*\)$/i.exec(
      rounded.value,
    );
    if (!div || div[2] !== total.name || round?.[1] !== ratio.name) return;
    const left = inputs.indexOf(div[1]);
    if (left < 0 || (mode === 'chart' && left !== outputs.length)) return;
    const fraction =
      operations.push({
        kind: 'divide',
        unit: 'ratio',
        left,
        right: denominator,
      }) - 1;
    const input =
      operations.push({ kind: 'percent', unit: 'percent', input: fraction }) -
      1;
    const index =
      operations.push({
        kind: 'round',
        unit: 'percent',
        input,
        digits: Number(round[2]),
      }) - 1;
    outputs.push({ name: rounded.name, index });
  }
  return { operations, outputs };
}

export function durationReadout(
  lines: readonly string[],
): ReportMetric | undefined {
  const show = /^show\s+(\$\w+)\s*\+\s*(["'])( ?%)\2$/i.exec(
    lines[lines.length - 1] ?? '',
  );
  if (!show) return;
  const result = durationShares(lines.slice(0, -1), 'scalar');
  if (!result || show[1] !== result.outputs[0].name) return;
  return {
    operations: result.operations,
    ...(show[3] === ' %' ? { spaceBeforePercent: true } : {}),
  };
}
