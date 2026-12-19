/** A complete, read-only SHOW program. No interpolation, execution or
 * partial evaluation of an otherwise unsupported script. */
export type InstanceCount =
  | { kind: 'all' }
  | { kind: 'self' }
  | { kind: 'row'; row: string };

export function parseInstanceCount(source: string): InstanceCount | undefined {
  if (source.length > 16_384) return;
  const lines = source.split(/\r\n?|\n/);
  if (lines.length > 128) return;
  const statements = lines.map((line) => line.trim()).filter(Boolean);
  let expression: string | undefined;
  if (statements.length === 1) {
    expression = /^SHOW[ \t]+(.+)$/i.exec(statements[0])?.[1];
  } else if (statements.length === 2) {
    const assignment = /^(\$[A-Za-z][A-Za-z0-9_]*)[ \t]*=[ \t]*(.+)$/.exec(
      statements[0],
    );
    if (
      !assignment ||
      assignment[1].toUpperCase() === '$THIS_BUTTON' ||
      /^SHOW[ \t]+(\$\w+)$/i.exec(statements[1])?.[1] !== assignment[1]
    )
      return;
    expression = assignment[2];
  }
  if (!expression) return;
  const query =
    /^COUNT[ \t]+INSTANCES(?:[ \t]+WHERE[ \t]+ROW[ \t]*=[ \t]*(.+))?$/i.exec(
      expression,
    );
  if (!query) return;
  if (!query[1]) return { kind: 'all' };
  if (/^\([ \t]*\$THIS_BUTTON[ \t]*\)$/i.test(query[1]))
    return { kind: 'self' };
  const row = /^"([^"\\\x00-\x1f]+)"$/.exec(query[1])?.[1];
  if (row?.trim() && row.length <= 4096) return { kind: 'row', row };
}
