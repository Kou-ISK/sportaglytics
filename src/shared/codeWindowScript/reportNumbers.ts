// Move the decimal point without a floating-point multiply. Operands
// originate in bounded scalar literals or the measured timeline.
export function shift(n: number, places: number): number {
  const [base, exponent] = String(n).split('e');
  return Number(base + 'e' + (Number(exponent ?? 0) + places));
}

// Align the operands before adding durations or computing a ratio.
// Only use a scale that preserves both decimal inputs exactly.
export function combine(
  a: number,
  b: number,
  op: 'sum' | 'divide' | 'multiply',
): number {
  const precision = (value: number): number => {
    const [base, exponent] = String(value).split('e');
    return (base.split('.')[1]?.length ?? 0) - Number(exponent ?? 0);
  };
  const digits = Math.max(0, precision(a), precision(b));
  const left = shift(a, digits);
  const right = shift(b, digits);
  if (
    Number.isSafeInteger(left) &&
    Number.isSafeInteger(right) &&
    shift(left, -digits) === a &&
    shift(right, -digits) === b
  ) {
    if (op === 'divide') return left / right;
    if (op === 'sum' && Number.isSafeInteger(left + right))
      return shift(left + right, -digits);
    if (op === 'multiply' && Number.isSafeInteger(left * right))
      return shift(left * right, -2 * digits);
  }
  return op === 'sum' ? a + b : op === 'divide' ? a / b : a * b;
}

// Apply decimal precision to the shortest round-trip decimal representation.
// Multiplying a float such as 0.29 by 100 before floor can drop a whole tick.
export function directedPrecision(
  value: number,
  digits: number,
  upward: boolean,
): number {
  const scaled = shift(value, digits);
  if (!Number.isFinite(scaled) || Math.abs(scaled) > Number.MAX_SAFE_INTEGER)
    return NaN;
  return shift(upward ? Math.ceil(scaled) : Math.floor(scaled), -digits);
}

// Numeric literals are operands, never script text or lookup keys.
export function scalar(text: string): number | undefined {
  if (!/^-?\d{1,15}(?:\.\d{1,12})?$/.test(text)) return;
  const value = Number(text);
  if (Math.abs(value) > Number.MAX_SAFE_INTEGER) return;
  return value;
}

export function absoluteLiteral(text: string): number | undefined {
  const pair = text.split('*');
  if (pair.length > 2) return;
  const left = scalar(pair[0].trim());
  const right = pair.length === 1 ? 1 : scalar(pair[1].trim());
  if (left === undefined || right === undefined) return;
  return Math.abs(combine(left, right, 'multiply'));
}

// STRING on two integer literals or previously measured counts. Keep
// STRING(selection, group) on the existing label-readout route.
export function integerCaption(expression: string): {
  suffix: string;
  expression: string;
  literal?: number;
} | undefined {
  const match =
    /^STRING[ \t]*\(([^()]+)\)(?:[ \t]*\+[ \t]*"([^"\\\x00-\x1f]{0,128})")?$/i.exec(
      expression,
    );
  if (!match) return;
  const inner = match[1].trim();
  const suffix = match[2] ?? '';
  if (/^\$\w+(?:[ \t]*\+[ \t]*\$\w+)?$/.test(inner))
    return { expression: inner, suffix };
  const sum = /^(\d{1,15})(?:[ \t]*\+[ \t]*(\d{1,15}))?$/.exec(inner);
  if (!sum) return;
  return {
    expression: inner,
    suffix,
    literal: Number(sum[1]) + Number(sum[2] ?? 0),
  };
}

// NUMBER examples 1 and 2. Only a final, fully quoted integer (or the
// explicitly documented empty string) can become a numeric literal here.
// Keep this out of the general operand parser and out of writer scripts.
export function convertedInteger(expression: string): number | undefined {
  const match = /^NUMBER[ \t]*\([ \t]*"(-?\d{1,15}|)"[ \t]*\)(?:[ \t]*\+[ \t]*([0-9]{1,15}))?$/i.exec(expression);
  if (!match) return;
  const value = Number(match[1]) + Number(match[2] ?? 0);
  return Number.isSafeInteger(value) ? value : undefined;
}
