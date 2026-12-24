// Split IF fields without turning quoted commas or a percentage tuple
// into another command. Each operand must still match its entire grammar.
export function fields(text: string, minimum = 2) {
  let quote = '',
    start = 0,
    depth = 0;
  const result: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (quote === c) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(' && ++depth > 5) return;
    else if (c === ')' && --depth < 0) return;
    else if (c === ',' && !depth) {
      if (result.length >= 2) return;
      result.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  result.push(text.slice(start).trim());
  if (!depth && !quote && result.length >= minimum && result.every(Boolean))
    return result;
}

export function colorCommand(text: string) {
  const color = /^(BUTTON|TEXT|OUTPUT)[ \t]+COLOR[ \t]*\(([\d, \t]+)\)$/i.exec(
    text,
  );
  if (!color) return;
  const target = color[1].toUpperCase();
  const parts = color[2].split(',').map((p) => p.trim());
  if (parts.length !== 3 && (parts.length !== 4 || target === 'OUTPUT')) return;
  if (!parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 100)) return;
  const [r, g, b, a = 100] = parts.map(Number);
  // TEXT COLOR publishes R,B,G whereas OUTPUT COLOR specifies R,G,B.
  // Only accept title colors invariant to that discrepancy.
  if (target === 'TEXT' && g !== b) return;
  const rgb = [r, g, b].map((n) => Math.round((n * 255) / 100)).join(', ');
  const value =
    a === 100 ? 'rgb(' + rgb + ')' : 'rgba(' + rgb + ', ' + a / 100 + ')';
  const key: 'color' | 'outputColor' | 'titleColor' =
    target === 'TEXT'
      ? 'titleColor'
      : target === 'BUTTON'
        ? 'color'
        : ('outputColor' as const);
  return { key, value } as const;
}
