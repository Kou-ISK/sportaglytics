import { combine, directedPrecision, shift } from './reportNumbers';
import { countBand } from './countColor';
import type { ReportMetric, Measurement } from './reportMetric';

export type MetricValue = {
  display: string;
  value: number | null;
  fill?: string;
  points?: { name: string; fill: string; value: number; display: string }[];
};

function clock(
  seconds: number,
  format: NonNullable<ReportMetric['format']>,
): string {
  const scale = 10 ** format.digits;
  const ticks = Math.round(shift(seconds, format.digits));
  const whole = Math.floor(ticks / scale);
  const mm = Math.floor(whole / 60);
  const pair = (value: number): string => String(value).padStart(2, '0');
  const prefix =
    format.kind === 'timer'
      ? String(Math.floor(mm / 60)) + ':' + pair(mm % 60)
      : pair(mm);
  const fraction = format.digits
    ? '.' + String(ticks % scale).padStart(format.digits, '0')
    : '';
  return prefix + ':' + pair(whole % 60) + fraction;
}

/** Undefined inputs and division by zero must never become a successful 0. */
export function evaluateMetric(
  program: ReportMetric,
  measure: (term: Measurement) => number | undefined,
): MetricValue {
  const values: number[] = [];
  const invalid = { display: '算出不可', value: null };
  for (const op of program.operations) {
    let value;
    switch (op.kind) {
      case 'literal':
        value = op.value;
        break;
      case 'abs':
        value = Math.abs(values[op.input]);
        break;
      case 'floor':
      case 'ceiling':
        value = directedPrecision(
          values[op.input],
          op.digits,
          op.kind === 'ceiling',
        );
        break;
      case 'measure':
        value = measure(op);
        // END alone defines a sentinel for the empty set. Never feed it
        // into a duration, an average or a clock as a real timestamp.
        if (op.statistic === 'end' && value === -1)
          return program.operations.length === 1 && !program.format
            ? { value: -1, display: '-1' }
            : invalid;
        break;
      case 'sum':
        value = combine(values[op.left], values[op.right], 'sum');
        break;
      case 'divide':
        if (values[op.right] === 0) {
          const zero = { display: '分母なし', value: null };
          return program.countColor && values[op.left] === 0
            ? { ...zero, fill: program.countColor.neutral }
            : zero;
        }
        value = combine(values[op.left], values[op.right], 'divide');
        break;
      case 'percent':
        value = shift(values[op.input], 2);
        break;
      case 'round': {
        value = shift(
          Math.round(shift(values[op.input], op.digits)),
          -op.digits,
        );
        break;
      }
    }
    if (
      value === undefined ||
      !Number.isFinite(value) ||
      (value < 0 && op.unit !== 'number') ||
      Math.abs(value) > Number.MAX_SAFE_INTEGER
    )
      return invalid;
    values.push(value);
  }
  const value = values[values.length - 1];
  if (value === undefined) return invalid;
  if (program.textSuffix !== undefined) {
    return Number.isSafeInteger(value) && value >= 0
      ? { value: null, display: String(value) + program.textSuffix }
      : invalid;
  }
  if (program.fixedDigits !== undefined) {
    const op = program.operations[values.length - 1];
    if (op.kind !== 'floor' || values[op.input] < 0) return invalid;
    return { value: null, display: value.toFixed(program.fixedDigits) };
  }
  if (program.chart) {
    const points = program.chart.map(({ name, fill, index }) => {
      const value = values[index];
      return {
        name,
        fill,
        value,
        display:
          String(value) +
          (program.operations[index].unit === 'percent' ? '%' : '件'),
      };
    });
    return {
      value: null,
      display: points.map((p) => p.name + ' ' + p.display).join(' / '),
      points,
    };
  }
  if (program.countColor) {
    return {
      value,
      display: value + '%',
      fill: countBand(program.countColor, values[0], values[1]),
    };
  }
  if (program.format) {
    if (!Number.isSafeInteger(Math.round(shift(value, program.format.digits))))
      return invalid;
    return { value, display: clock(value, program.format) };
  }
  const { unit } = program.operations[values.length - 1];
  const suffix =
    unit === 'percent'
      ? (program.spaceBeforePercent ? ' %' : '%')
      : unit === 'seconds'
        ? ' 秒'
        : unit === 'count'
          ? '件'
          : '';
  return { value, display: String(Number(value.toFixed(6))) + suffix };
}
