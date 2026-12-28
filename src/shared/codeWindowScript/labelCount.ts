import { selectionLimit } from './selectionLimit';
import { parseCountSelection } from './instanceSelection';
import { isReservedVariable } from './stateReferences';
import type { InstanceCount } from './instanceCount';

type RangeTest = { comparison: '<' | '<=' | '>' | '>='; value: number };
export type LabelMeasure =
  | {
      kind: 'occurrences';
      group?: string;
      name?: string;
      limit?: { offset: number; take: number };
    }
  | { kind: 'intersection'; pairs: { group: string; name: string }[] }
  | { kind: 'pair'; group: string; name?: string }
  | { kind: 'numeric'; group: string; tests: RangeTest[] };

export type CountOutputRule = {
  other: string;
  above: string;
  otherwise: string;
};

const literal = (s: string) => s.length <= 4096 && !!s.trim();

// Dot notation matches BOTH attributes on the same label. The empty
// second literal is Hudl's wildcard. A separate GROUP predicate instead
// matches anywhere in the same scene and is handled by instanceSelection.
export function parseLabelMeasure(text: string, signed = false): InstanceCount | undefined {
  const pair = /^"([^"\\\x00-\x1f]+)"\."([^"\\\x00-\x1f]*)"$/.exec(text);
  if (pair && literal(pair[1]) && (!pair[2] || literal(pair[2])))
    return {
      kind: 'all',
      tally: { kind: 'pair', group: pair[1], name: pair[2] || undefined },
    };
  const numeric = /^INSTANCES[ \t]+WHERE[ \t]+\((.+)\)$/i.exec(text);
  if (numeric) return numericGroup(numeric[1]);
  const labels =
    /^(?:LABELS|LABEL[ \t]+"([^"\\\x00-\x1f]+)")(?:[ \t]+(IN[ \t]+INSTANCES))?(?:[ \t]+WHERE[ \t]+ROW[ \t]*=[ \t]*"([^"\\\x00-\x1f]+)")?(?:[ \t]+LIMIT[ \t]+(-?\d+)(?:[ \t]*,[ \t]*(-?\d+))?)?$/i.exec(
      text,
    );
  if (!labels) return;
  const [, name, instances, row, first, second] = labels;
  if ((name && !literal(name)) || (row && !literal(row))) return;
  const tally: LabelMeasure = { kind: 'occurrences', name };
  if (first) {
    const limit = selectionLimit(first,second);
    if (!instances || !limit || (!signed && (limit.offset<0 || limit.take<0))) return;
    tally.limit = limit;
  }
  return row ? { kind: 'row', row, tally } : { kind: 'all', tally };
}

// Retain a bounded decimal representation. Avoid silently rounding long
// literals into (or out of) the requested interval.
export function groupNumber(text: string): number | undefined {
  if (/^\d+(?:\.\d+)?$/.test(text) && text.replace('.', '').length <= 15)
    return Number(text);
}

function numericGroup(expression: string): InstanceCount | undefined {
  const term =
    /[ \t]*LABEL_IN_GROUP[ \t]+"([^"\\\x00-\x1f]+)"[ \t]*(<=|>=|<|>)[ \t]*(\d+(?:\.\d+)?)[ \t]*/iy;
  const first = term.exec(expression);
  if (!first || !literal(first[1])) return;
  const tests: RangeTest[] = [];
  let match = first;
  for (;;) {
    const value = groupNumber(match[3]);
    if (match[1] !== first[1] || value === undefined) return;
    tests.push({ comparison: match[2] as RangeTest['comparison'], value });
    if (term.lastIndex === expression.length) break;
    if (tests.length === 2 || !/[ \t]$/.test(match[0])) return;
    const and = /^AND[ \t]+/i.exec(expression.slice(term.lastIndex));
    if (!and) return;
    term.lastIndex += and[0].length;
    const next = term.exec(expression);
    if (!next) return;
    match = next;
  }
  return { kind: 'all', tally: { kind: 'numeric', group: first[1], tests } };
}

function percentColor(text: string): string | undefined {
  const match =
    /^OUTPUT[ \t]+COLOR[ \t]*\([ \t]*(\d{1,3})[ \t]*,[ \t]*(\d{1,3})[ \t]*,[ \t]*(\d{1,3})[ \t]*\)$/i.exec(
      text,
    );
  if (!match) return;
  const channels = match.slice(1).map(Number);
  if (channels.some((n) => n > 100)) return;
  return (
    '#' +
    channels
      .map((n) =>
        Math.round((n * 255) / 100)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

// OUTPUT COLOR example 2. Only literal row counts with two distinct
// bindings and a closed IF. The branches can never change the recording.
export function parseCountComparison(
  lines: string[],
  sets = true,
): InstanceCount | undefined {
  if (lines.length !== 4 || lines[3].length > 512) return;
  const assignment = /^(\$[A-Za-z][A-Za-z0-9_]*)[ \t]*=[ \t]*COUNT[ \t]+(.+)$/i;
  const read = (line: string) => {
    const match = assignment.exec(line);
    if (!match || isReservedVariable(match[1])) return;
    // Partial archives retain only the original double-quoted row example.
    if (!sets && !/^"[^"]+"[ \t]+WHERE[ \t]+ROW[ \t]*=[ \t]*"[^"]+"$/i.test(match[2])) return;
    const query = parseCountSelection(match[2]);
    if (query?.kind !== 'row' || query.times || !query.labels ||
        (query.labels.operator && query.labels.operator !== 'and not')) return;
    return { variable: match[1], query, label: query.labels.left };
  };
  const first = read(lines[0]);
  const second = read(lines[1]);
  const name = /^SHOW[ \t]+(\$\w+)$/i.exec(lines[2])?.[1];
  const rule =
    /^IF[ \t]*\([ \t]*(\$\w+)[ \t]*>[ \t]*(\$\w+)[ \t]*,[ \t]*(OUTPUT[ \t]+COLOR[ \t]*\([\d, \t]+\))[ \t]*,[ \t]*(OUTPUT[ \t]+COLOR[ \t]*\([\d, \t]+\))[ \t]*\)$/i.exec(
      lines[3],
    );
  if (
    !first ||
    !second ||
    !name ||
    !rule ||
    first.variable.toUpperCase() === second.variable.toUpperCase() ||
    name !== rule[1]
  )
    return;
  const [shown, other] = name === first.variable ? [first, second] : [second, first];
  if (shown.variable !== name || other.variable !== rule[2]) return;
  // The compared selection must differ only in its primary label. Require
  // identical row, exclusion direction, group and AND NOT operands.
  const alternative = { ...shown.query, labels: { ...shown.query.labels, left: other.label } };
  if (JSON.stringify(alternative) !== JSON.stringify(other.query)) return;
  const above = percentColor(rule[3]);
  const otherwise = percentColor(rule[4]);
  if (above && otherwise)
    return {
      ...shown.query,
      outputRule: { other: other.label, above, otherwise },
    };
}
