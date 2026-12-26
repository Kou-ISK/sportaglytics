import { binding, linesOf } from './instanceCount';
import type { ReportMetric } from './reportMetric';

export type CountColor = {
  total: string;
  part: string;
  low: number;
  end: number;
  high: number;
  below: string;
  middle: string;
  above: string;
  neutral: string;
};

export type CountSources = {
  row: (id: string) => { name: string; buttonId: string } | undefined;
  color: (id: string) => string | undefined;
};

// Only a complete two-row program from Hudl's "Change Button Color using
// Scripted Variables". References are data, never interpolated into syntax.
function colorId(command: string): string | undefined {
  return /^button\s+color\s+#(["'])([a-z0-9_]+)\1$/i.exec(command)?.[2];
}
function readCount(value: string): string | undefined {
  return /^count\s+instances\s+where\s+row\s*=\s*#(["'])([a-z0-9_]+)\1$/i.exec(
    value,
  )?.[2];
}

function branch(text: string): { condition: string; id: string } | undefined {
  const args = /^if\s*\(\s*([^,()]+),\s*([^,()]+)\)$/i.exec(text);
  if (!args) return;
  const id = colorId(args[2].trim());
  if (id) return { condition: args[1].trim(), id };
}

export function parseCountColor(
  source: string,
  refs: CountSources,
): ReportMetric | undefined {
  const lines = linesOf(source);
  if (lines.length !== 9) return;
  const initial = colorId(lines[0]);
  const base = binding(lines[1]);
  const hits = binding(lines[2]);
  const ratio = binding(lines[3]);
  if (
    !initial ||
    !base ||
    !hits ||
    !ratio ||
    new Set([base, hits, ratio].map((v) => v.name.toLowerCase())).size !== 3
  )
    return;
  const denominator = readCount(base.value);
  const numerator = readCount(hits.value);
  const math = /^(\$\w+)\s*\/\s*(\$\w+)\s*\*\s*100$/.exec(ratio.value);
  const show =
    /^show\s+round\s*\(\s*(\$\w+)\s*,\s*0\s*\)\s*\+\s*(["'])%\2$/i.exec(
      lines[4],
    );
  if (
    !denominator ||
    !numerator ||
    math?.[1] !== hits.name ||
    math[2] !== base.name ||
    show?.[1] !== ratio.name
  )
    return;
  const [upper, band, lower, zero] = lines.slice(5).map(branch);
  if (!upper || !band || !lower || !zero || zero.id !== initial) return;
  const max = /^(\$\w+)\s*>=\s*(\d{1,3})$/.exec(upper.condition);
  const range =
    /^(\$\w+)\s*>=\s*(\d{1,3})\s+and\s+(\$\w+)\s*<\s*(\d{1,3})$/i.exec(
      band.condition,
    );
  const min = /^(\$\w+)\s*<\s*(\d{1,3})$/.exec(lower.condition);
  const empty = /^(\$\w+)\s*=\s*0\s+and\s+(\$\w+)\s*=\s*0$/i.exec(
    zero.condition,
  );
  if (
    max?.[1] !== ratio.name ||
    range?.[1] !== ratio.name ||
    range[3] !== ratio.name ||
    min?.[1] !== ratio.name ||
    empty?.[1] !== base.name ||
    empty[2] !== hits.name
  )
    return;
  const low = Number(min[2]),
    end = Number(range[4]),
    high = Number(max[2]);
  // Do not close gaps left by the author, or assume an order for overlapping writes.
  if (low !== Number(range[2]) || low >= end || end > high || high > 100)
    return;
  const total = refs.row(denominator),
    part = refs.row(numerator);
  const neutral = refs.color(initial),
    above = refs.color(upper.id),
    middle = refs.color(band.id),
    below = refs.color(lower.id);
  if (
    !total ||
    !part ||
    total.name === part.name ||
    !neutral ||
    !above ||
    !middle ||
    !below
  )
    return;
  return {
    countColor: {
      total: total.buttonId,
      part: part.buttonId,
      low,
      end,
      high,
      neutral,
      above,
      middle,
      below,
    },
    operations: [
      {
        kind: 'measure',
        unit: 'count',
        query: { kind: 'row', row: total.name },
      },
      {
        kind: 'measure',
        unit: 'count',
        query: { kind: 'row', row: part.name },
      },
      { kind: 'divide', unit: 'ratio', left: 1, right: 0 },
      { kind: 'percent', unit: 'percent', input: 2 },
      { kind: 'round', unit: 'percent', digits: 0, input: 3 },
    ],
  };
}

export function countBand(
  colors: CountColor,
  total: number,
  part: number,
): string {
  // Cross multiplication preserves exact boundary decisions before ROUND.
  if (!total) return colors.neutral;
  if (part * 100 >= colors.high * total) return colors.above;
  if (part * 100 < colors.low * total) return colors.below;
  return part * 100 < colors.end * total ? colors.middle : colors.neutral;
}
