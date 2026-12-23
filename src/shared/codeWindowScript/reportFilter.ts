import { binding, linesOf } from './instanceCount';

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
  const init = binding(lines[0]);
  if (!init || !['""', "''"].includes(init.value)) return;
  const last =
    /^show\s+count\s+(\$\w+)\s+where\s+row\s*=\s*#(["'])([\w]+)\2$/i.exec(
      lines.at(-1)!,
    );
  if (
    !last ||
    last[1] !== init.name ||
    /^show\s+(\$\w+)$/i.exec(lines.at(-2)!)?.[1] !== init.name ||
    /^rename\s+(\$\w+)$/i.exec(lines.at(-3)!)?.[1] !== init.name
  )
    return;
  const row = readRow(last[3]);
  if (!row) return;
  const choices: ReportFilter['choices'] = [];
  for (const line of lines.slice(1, -3)) {
    const m =
      /^if\s*\(\s*button\s+#(["'])(\w+)\1\s+state\s*(?:=\s*1|(?:!=|>)\s*0)\s*,\s*(\$\w+)\s*=\s*#(["'])(\w+)\4\s*\)$/i.exec(
        line,
      );
    if (!m || m[3] !== init.name || m[2] !== m[5] || m[2] === last[3]) return;
    const label = readChoice(m[2]);
    if (
      !label?.trim() ||
      label.length > 4096 ||
      choices.some((c) => c.id === m[2] || c.label === label)
    )
      return;
    choices.push({ id: m[2], label });
  }
  return { row, choices };
}
