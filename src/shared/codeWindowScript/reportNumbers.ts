// Apply decimal precision to the shortest round-trip decimal representation.
// Multiplying a float such as 0.29 by 100 before floor can drop a whole tick.
export function directedPrecision(
  value: number,
  digits: number,
  upward: boolean,
): number {
  const shift = (n: number, places: number): number => {
    const [base, exponent] = String(n).split('e');
    return Number(base + 'e' + (Number(exponent ?? 0) + places));
  };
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
  return Math.abs(left * right);
}
