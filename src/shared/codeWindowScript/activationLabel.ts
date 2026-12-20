/** The complete two-statement, self-referencing Code form of ADD LABEL.
 * This describes a write on activation. Merely reading it has no effect. */
export interface ActivationLabel {
  readonly group: string;
  readonly name: string;
  readonly trackingId: string;
}

export function readActivationLabel(source: string, identifier: string): ActivationLabel | undefined {
  if (source.length > 16384 || !/^[A-Za-z0-9]+$/.test(identifier)) return;
  const lines = source.split(/\r\n?|\n/);
  if (lines.length > 128) return;
  const statements = lines.map(line => line.trim()).filter(line => line && !line.startsWith('//'));
  if (statements.length !== 2) return;
  const binding = /^\$([a-z_][a-z0-9_]*)\s*=\s*(?:"([^"]+)"|'([^']+)')$/i.exec(statements[0]);
  if (!binding || binding[1].toUpperCase() === 'THIS_BUTTON') return;
  const guard = /^if\s*\(\s*button\s*#\s*(["'])([a-z0-9]+)\1\s+state\s*=\s*1\s*,\s*/i.exec(statements[1]);
  if (!guard || guard[2] !== identifier) return;
  const write = /^add\s+label\s+(?:"([^"]+)"|'([^']+)')\s*:\s*\$([a-z_][a-z0-9_]*)\s+with\s+id\s+(["'])([a-z0-9]+)\4\s*\)$/i
    .exec(statements[1].slice(guard[0].length));
  if (!write || write[3] !== binding[1]) return;
  const group = write[1] ?? write[2];
  const name = binding[2] ?? binding[3];
  if ([group, name].some(s => !s || s !== s.trim() || s.length > 4096 || s.includes('\\'))) return;
  return { group, name, trackingId: write[5] };
}
