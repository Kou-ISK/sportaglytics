import { validNamedCount, type NamedCount } from '../timeline/namedCounts';

export type OpenOutput =
  | { kind: 'named'; request: NamedCount }
  | { kind: 'open'; name: string; output: string }
  | { kind: 'fromAll'; row?: string };

export function readOpenOutput(line: string): OpenOutput | undefined {
  // FROM, second glossary example. Parse literal timeline names, including
  // commas inside quotes. Never interpret names as paths or expressions.
  const from = /^SHOW\s+COUNT\s+(?:INSTANCES|"([^"\\]+)")\s+FROM\s+((?:"[^"\\]+"\s*,\s*)*"[^"\\]+")\s+WHERE\s+ROW\s*=\s*"([^"\\]+)"$/i.exec(line);
  if (from) {
    const timelines = [...from[2].matchAll(/"([^"]+)"/g)].map(m => m[1]);
    const request = {timelines, row: from[3], label: from[1]};
    if (validNamedCount(request)) return {kind: 'named', request};
    return;
  }
  const open = /^IF\s*\(\s*"([^"]+)"\s+OPEN\s*,\s*SHOW\s+"([^"]+)"\s*\)$/i.exec(line);
  if (open && open[1].trim()) return {kind:'open',name:open[1],output:open[2]};
  const all = /^SHOW\s+COUNT\s+INSTANCES\s+FROM\s+ALL\s+TIMELINES(?:\s+WHERE\s+ROW\s*=\s*"([^"]+)")?$/i.exec(line);
  if (all && (all[1] === undefined || all[1].trim())) return {kind:'fromAll',row:all[1]};
}
