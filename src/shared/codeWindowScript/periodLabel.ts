import { binding, linesOf } from './instanceCount';

type Caption = { prefix: string; offset: number };
export type PeriodLabel = {
  marker: string;
  tick: string;
  first: Caption;
  later?: Caption;
};

// These are two complete label programs. No evaluation of arbitrary expressions
// or implicit conversion between an instance, its time and its row count.
const firstStart = /^start\s+instances\s+where\s+row\s*=\s*"([^"\\]+)"\s+limit\s+0\s*,\s*1$/i;
const lastStart = /^start\s+instances\s+where\s+row\s*=\s*"([^"\\]+)"\s+limit\s+-1\s*,\s*-1$/i;
const count = /^count\s+instances\s+where\s+row\s*=\s*"([^"\\]+)"$/i;
const since = /^count\s+instances\s+where\s+row\s*=\s*"([^"\\]+)"\s+and\s+start\s+time\s*>\s*(\$\w+)$/i;
const caption = /^"([^"\\]+)"\s*\+\s*\(\s*(\d+)\s*\+\s*(\$\w+)\s*\)$/;
const rename = /^if\s*\(\s*(\$\w+)\s*([=>])\s*(0|\$\w+)\s*,\s*rename\s+(\$\w+)\s*\)$/i;

export function parsePeriodLabel(source: string): PeriodLabel | undefined {
  const lines = linesOf(source);
  if (lines.length !== 5 && lines.length !== 9) return;
  const names = new Set<string>();
  function read(index: number, pattern: RegExp, overwrite?: string) {
    const entry = binding(lines[index]);
    if (!entry || (entry.name !== overwrite && names.has(entry.name.toUpperCase()))) return;
    const match = pattern.exec(entry.value);
    if (!match || !match[1].trim() || match[1].length > 1024 || /[\x00-\x1f]/.test(match[1])) return;
    names.add(entry.name.toUpperCase());
    return { id: entry.name, text: match[1], offset: Number(match[2]), ref: match[3] ?? match[2] };
  }
  function selects(index: number, left: string, op: string, right: string, result: string) {
    const rule = rename.exec(lines[index]);
    return rule && rule[1] === left && rule[2] === op && rule[3] === right && rule[4] === result;
  }
  const start = read(0, firstStart);
  const ticks = read(1, count);
  const initial = read(2, caption);
  if (!start || !ticks || !initial || initial.ref !== ticks.id || !Number.isSafeInteger(initial.offset)) return;
  const plan = {
    marker: start.text, tick: ticks.text,
    first: { prefix: initial.text, offset: initial.offset },
  };
  if (lines.length === 5) {
    if (read(3, count)?.text === start.text && selects(4, start.id, '>', '0', initial.id)) return plan;
    return;
  }
  const end = read(3, lastStart);
  const recent = read(4, since);
  const later = read(5, caption);
  // The last count may reuse the first count's variable after both captions
  // have been assigned. Neither condition may refer to the overwritten count.
  if (!end || end.text !== start.text || !recent || recent.text !== ticks.text ||
      recent.ref !== end.id || !later || later.ref !== recent.id ||
      !Number.isSafeInteger(later.offset) || read(6, count, ticks.id)?.text !== start.text ||
      !selects(7, start.id, '=', end.id, initial.id) || !selects(8, end.id, '>', start.id, later.id)) return;
  return { ...plan, later: { prefix: later.text, offset: later.offset } };
}
