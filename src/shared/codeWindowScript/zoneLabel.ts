import { binding, linesOf } from './instanceCount';

// Code & Report Events. Bind the complete dataflow, including the second
// read of the group. The intermediate suffixed group is NOT the output.
const title = /^button\s+name\s+"([\w-]+)"$/i;
const mark = /^start\s+instances\s+where\s+row\s*=\s*"([^"\\]+)"\s+limit\s+-1\s*,\s*1$/i;
const tally = /^count\s+instances\s+where\s+row\s*=\s*"([^"\\]+)"\s+and\s+start\s+time\s*>=\s*(\$\w+)$/i;
const rowCount = /^count\s+instances\s+where\s+row\s*=\s*"([^"\\]+)"$/i;
const plus = /^(\$\w+)\s*\+\s*1$/;
const join = /^(\$\w+)\s*\+\s*"(\.? )"\s*\+\s*(\$\w+)$/;
const labels = /^count\s+"([^"\\]+)"\s+where\s+row\s*=\s*"([^"\\]+)"$/i;
const suffix = /^button\s+name\s+"([\w-]+)"\s*\+\s*" "\s*\+\s*(\$\w+)$/i;
const branch = /^if\s*\(\s*button\s+#(['"])([\w-]+)\1\s+state\s*(?:=\s*1|(?:!=|>)\s*0)\s*,\s*rename\s+(\$\w+)\s*\)$/i;

function declarations(lines: string[], patterns: RegExp[]) {
  const seen = new Set<string>();
  const values = [];
  for (const [i, pattern] of patterns.entries()) {
    const entry = binding(lines[i]);
    if (!entry || seen.has(entry.name.toUpperCase())) return;
    seen.add(entry.name.toUpperCase());
    const match = pattern.exec(entry.value);
    if (!match || match.slice(1).some(v => !v || v.length > 1024 || /[\x00-\x1f]/.test(v))) return;
    values.push({ id: entry.name, match });
  }
  return values;
}

export function parseZoneLabel(source: string) {
  const lines = linesOf(source);
  // The worked example reads the same group a second time after building
  // an unused suffix. Accept the direct flow too, never a partial suffix.
  const direct = lines.length === 8;
  if (!direct && lines.length !== 11) return;
  const entries = declarations(lines, [title, mark, tally, plus, join, title, ...(direct ? [] : [rowCount, join])]);
  if (!entries) return;
  const [zone, start, count, number, output, group, total, unused] = entries;
  const second = direct ? undefined : binding(lines[8]);
  if (count.match[2] !== start.id || number.match[1] !== count.id ||
      output.match[1] !== number.id || output.match[2] !== '. ' || output.match[3] !== zone.id ||
      (!direct && (total.match[1] !== start.match[1] || unused.match[1] !== group.id ||
      unused.match[2] !== ' ' || unused.match[3] !== total.id ||
      second?.name !== group.id || title.exec(second.value)?.[1] !== group.match[1])) ||
      /^rename\s+(\$\w+)$/i.exec(lines.at(-2)!)?.[1] !== output.id ||
      /^rename\s+group\s+(\$\w+)$/i.exec(lines.at(-1)!)?.[1] !== group.id ||
      !start.match[1].trim() || !count.match[1].trim()) return;
  return { marker: start.match[1], tick: count.match[1], zone: zone.match[1], group: group.match[1] };
}

export function parsePhaseTitle(source: string, marker: string) {
  const lines = linesOf(source);
  if (lines.length !== 6) return;
  const entries = declarations(lines, [labels, labels, suffix, suffix]);
  if (!entries) return;
  const phases = [];
  for (const i of [0, 1]) {
    const condition = branch.exec(lines[i + 4]);
    const count = entries[i], caption = entries[i + 2];
    if (!condition || count.match[2] !== marker || !count.match[1].trim() ||
        caption.match[2] !== count.id || caption.match[1] !== condition[2] ||
        condition[3] !== caption.id) return;
    phases.push({ id: condition[2], label: count.match[1] });
  }
  if (phases[0].id !== phases[1].id) return phases;
}
