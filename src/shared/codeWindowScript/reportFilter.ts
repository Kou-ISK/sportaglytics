import { bindNames, binding, linesOf, nameOperand } from './instanceCount';

export interface ReportFilter {
  row: string;
  choices: { id: string; label: string }[];
}

// Hudl Filter Labels, Action #1. Accept only a complete, finite switch table.
// Each choice reads its own saved name. SHOW has no row constraint, whereas
// SHOW COUNT does. No variable is substituted back into source text.
export function parseReportFilter(
  source: string,
  readRow: (id: string) => string | undefined,
  readChoice: (id: string) => string | undefined,
): ReportFilter | undefined {
  const lines = linesOf(source);
  if (lines.length < 6 || lines.length > 36) return;
  const slots: string[] = [];
  while (lines.length && bindNames([lines[0]])) slots.push(lines.shift()!);
  if (lines.length < 6) return;
  const init = binding(lines[0]);
  if (!init || !['""', "''"].includes(init.value)) return;
  const aliases = bindNames(slots, init.name);
  if (!aliases) return;
  const used = new Set<string>();
  const readName = (token: string) => {
    if (!token.startsWith('$')) return nameOperand(token);
    used.add(token);
    return aliases.get(token);
  };
  const last = /^show\s+count\s+(\$\w+)\s+where\s+row\s*=\s*(.+)$/i.exec(
    lines.at(-1)!,
  );
  if (
    !last ||
    last[1] !== init.name ||
    /^show\s+(\$\w+)$/i.exec(lines.at(-2)!)?.[1] !== init.name ||
    /^rename\s+(\$\w+)$/i.exec(lines.at(-3)!)?.[1] !== init.name
  )
    return;
  const key = readName(last[2]);
  if (!key) return;
  const row = readRow(key);
  if (!row) return;
  const choices: ReportFilter['choices'] = [];
  for (const line of lines.slice(1, -3)) {
    const m =
      /^if\s*\(\s*button\s+#(["'])(\w+)\1\s+state\s*(?:=\s*1|(?:!=|>)\s*0)\s*,\s*(\$\w+)\s*=\s*(\S.*)\)$/i.exec(
        line,
      );
    if (
      !m ||
      m[3] !== init.name ||
      m[2] !== readName(m[4].trimEnd()) ||
      m[2] === key
    )
      return;
    const label = readChoice(m[2]);
    if (
      !label?.trim() ||
      label.length > 4096 ||
      choices.some((c) => c.id === m[2] || c.label === label)
    )
      return;
    choices.push({ id: m[2], label });
  }
  if (used.size !== aliases.size) return;
  return { row, choices };
}
