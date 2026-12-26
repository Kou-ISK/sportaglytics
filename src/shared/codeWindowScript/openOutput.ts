export type OpenOutput =
  | { kind: 'open'; name: string; output: string }
  | { kind: 'fromAll'; row?: string };

export function readOpenOutput(line: string): OpenOutput | undefined {
  const open = /^IF\s*\(\s*"([^"]+)"\s+OPEN\s*,\s*SHOW\s+"([^"]+)"\s*\)$/i.exec(line);
  if (open && open[1].trim()) return {kind:'open',name:open[1],output:open[2]};
  const all = /^SHOW\s+COUNT\s+INSTANCES\s+FROM\s+ALL\s+TIMELINES(?:\s+WHERE\s+ROW\s*=\s*"([^"]+)")?$/i.exec(line);
  if (all && (all[1] === undefined || all[1].trim())) return {kind:'fromAll',row:all[1]};
}
