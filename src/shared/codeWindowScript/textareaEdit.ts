// Textareas expose LF even for imported CRLF/CR files. Preserve the original
// bytes outside the edited span and use the existing convention for new lines.
export function applyTextareaEdit(original: string, edited: string): string {
  if (!original.includes('\r')) return edited;
  const logical = original.replace(/\r\n?/g, '\n');
  if (logical === edited) return original;
  let start = 0;
  while (start < logical.length && logical[start] === edited[start]) start++;
  let suffix = 0;
  while (
    suffix < Math.min(logical.length, edited.length) - start &&
    logical[logical.length - 1 - suffix] === edited[edited.length - 1 - suffix]
  )
    suffix++;
  const offset = (n: number): number => {
    let i = 0;
    while (n-- > 0) i += original.startsWith('\r\n', i) ? 2 : 1;
    return i;
  };
  const end = offset(logical.length - suffix);
  const newline = original.match(/\r\n|[\r\n]/)?.[0] ?? '\n';
  return (
    original.slice(0, offset(start)) +
    edited.slice(start, edited.length - suffix).replace(/\n/g, newline) +
    original.slice(end)
  );
}
