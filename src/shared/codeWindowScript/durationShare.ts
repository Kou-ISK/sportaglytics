import { binding } from './literalBinding';
import { bindNames } from './instanceCount';
import { parseSelection, type CountNames } from './instanceSelection';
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
  names?: CountNames,
  aliases: ReadonlyMap<string, string> = new Map(),
): Shares | undefined {
  const size = mode === 'chart' ? (lines.length - 1) / 3 : lines.length - 3;
  if (!Number.isInteger(size) || size < 2 || size > 15) return;
  const ids = new Set([...aliases.keys()].map((key) => key.toLowerCase()));
  const used = new Set<string>();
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
    // Bind only the final row operand. Never insert the resulting title
    // into a script or consume a row alias as a label.
    const selection = source[1] ? source[2] : 'instances ' + source[2];
    const slot = /\bwhere[ \t]+row[ \t]*=[ \t]*(\$[A-Za-z]\w*)$/i.exec(
      selection,
    )?.[1];
    const key = slot && aliases.get(slot);
    if (slot && !key) return;
    const query = parseSelection(
      selection,
      names,
      slot && key ? new Map([[slot, key]]) : undefined,
    );
    if (slot) used.add(slot);
    if (
      query?.kind !== 'row' ||
      !query.row.trim() ||
      query.row.length > 4096 ||
      /[\x00-\x1f]/.test(query.row) ||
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
  if (used.size !== aliases.size) return;
  const total = declare(lines[size]);
  if (!total) return;
  const terms = total.value.split(/\s*\+\s*/);
  if (
    terms.length !== size ||
    new Set(terms).size !== size ||
    terms.some((term) => !inputs.includes(term))
  )
    return;
  let denominator = inputs.indexOf(terms[0]);
  for (let i = 1; i < size; i++) {
    denominator =
      operations.push({
        kind: 'sum',
        unit: 'seconds',
        left: denominator,
        right: inputs.indexOf(terms[i]),
      }) - 1;
  }
  const numerators = new Set<number>();
  const outputs: Shares['outputs'] = [];
  for (let i = size + 1; i < lines.length; i += 2) {
    const ratio = declare(lines[i]);
    const replacement = binding(lines[i + 1]);
    // The percentage example rounds its immediately preceding scalar
    // in place. Never allow a write back into a title or the denominator.
    const rounded =
      replacement && replacement.name === ratio?.name
        ? replacement
        : declare(lines[i + 1]);
    if (!ratio || !rounded) return;
    const div = /^(\$\w+)\s*\/\s*(\$\w+)\s*\*\s*100$/.exec(ratio.value);
    const round = /^round\s*\(\s*(\$\w+)\s*,\s*([0-3])\s*\)$/i.exec(
      rounded.value,
    );
    if (!div || div[2] !== total.name || round?.[1] !== ratio.name) return;
    const left = inputs.indexOf(div[1]);
    if (left < 0 || numerators.has(left)) return;
    numerators.add(left);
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
  names?: CountNames,
): ReportMetric | undefined {
  const show = /^show\s+(\$\w+)\s*\+\s*(["'])( ?%)\2$/i.exec(
    lines[lines.length - 1] ?? '',
  );
  if (!show) return;
  const start = lines.findIndex((line) =>
    /^length\s+instances\b/i.test(binding(line)?.value ?? ''),
  );
  if (start < 0) return;
  const aliases = bindNames(lines.slice(0, start));
  if (!aliases) return;
  const result = durationShares(
    lines.slice(start, -1),
    'scalar',
    names,
    aliases,
  );
  if (!result || show[1] !== result.outputs[0].name) return;
  return {
    operations: result.operations,
    ...(show[3] === ' %' ? { spaceBeforePercent: true } : {}),
  };
}
