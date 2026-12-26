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
