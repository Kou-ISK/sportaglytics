import { binding, linesOf, type InstanceCount } from './instanceCount';
import type { CountNames } from './instanceSelection';
import type { Measurement, ReportMetric } from './reportMetric';
import type { CodeWindowScriptInput } from './resolveNames';

// Hudl Japan, scripting examples 1 and 2. The bare self token here belongs
// only to a recording Code. Do not add it to general selections or movie commands.
export function nativeTally(
  source: string,
  names?: CountNames,
): InstanceCount | undefined {
  const lines = linesOf(source);
  if (lines.length !== 1) return;
  const match = /^SHOW\s+COUNT\s+(.+)$/i.exec(lines[0]);
  if (!match) return;
  const pair = /^"([^"\\\x00-\x1f]+)":"([^"\\\x00-\x1f]*)"$/.exec(match[1]);
  if (pair && valid(pair[1]) && (!pair[2] || valid(pair[2]))) {
    return {
      kind: 'all',
      tally: {
        kind: 'occurrences',
        group: pair[1],
        name: pair[2] || undefined,
      },
    };
  }
  const self = /^(.+?)\s+WHERE\s+ROW\s*=\s*\$THIS_BUTTON$/i.exec(match[1]);
  if (!self) return;
  if (/^INSTANCES$/i.test(self[1])) return { kind: 'self' };
  const token = /^LABEL\s+(#)?"([^"\\\x00-\x1f]+)"$/i.exec(self[1]);
  if (!token) return;
  const id = token[2];
  if (token[1] && (!names?.aliasIds?.has(id) || !/^[a-z0-9_]+$/i.test(id)))
    return;
  const name = token[1] ? names?.label.get(id) : id;
  if (name && valid(name))
    return { kind: 'self', tally: { kind: 'occurrences', name } };
}

const valid = (s: string) => s.length <= 4096 && !!s.trim();

function lengthRow(row: string): Measurement {
  return {
    kind: 'measure',
    unit: 'seconds',
    instanceDuration: true,
    query: { kind: 'row', row },
  };
}

type Share = { ids: [string, string]; numerator: 0 | 1 };

// Only the published two-row duration calculation. Both IDs select authored
// rows, never the other button's output. No arithmetic expression evaluator.
function share(lines: string[]): Share | undefined {
  if (lines.length !== 3) return;
  const a = binding(lines[0]),
    b = binding(lines[1]);
  if (!a || !b || a.name.toUpperCase() === b.name.toUpperCase()) return;
  const id = (s: string) =>
    /^LENGTH\s+INSTANCES\s+WHERE\s+ROW\s*=\s*#"([a-z0-9_]+)"$/i.exec(s)?.[1];
  const x = id(a.value),
    y = id(b.value);
  if (!x || !y || x === y) return;
  const show =
    /^SHOW\s+ROUND\s*\(\s*(\$\w+)\s*\/\s*\(\s*(\$\w+)\s*\+\s*(\$\w+)\s*\)\s*\*\s*100\s*,\s*0\s*\)\s*\+\s*"%"$/i.exec(
      lines[2],
    );
  if (
    !show ||
    show[2] !== a.name ||
    show[3] !== b.name ||
    (show[1] !== a.name && show[1] !== b.name)
  )
    return;
  return { ids: [x, y], numerator: show[1] === a.name ? 0 : 1 };
}

// Volumes 3 and 4 use the same committed intervals and Report evaluator.
// Only a complete, unlinked native Code can supply a recording duration.
export function recordingDurations(
  buttons: readonly CodeWindowScriptInput[],
): ReadonlyMap<string, ReportMetric> {
  const result = new Map<string, ReportMetric>();
  const ids = new Map<string, CodeWindowScriptInput | null>();
  const shares = new Map<CodeWindowScriptInput, Share>();
  const eligible = (b: CodeWindowScriptInput) =>
    b.native &&
    b.nativeCode &&
    b.allowInstanceCount &&
    b.textScope === 'native' &&
    !b.skipEvaluation &&
    valid(b.name);
  for (const b of buttons) {
    const id = b.scriptIdentifier;
    if (id) ids.set(id, ids.has(id) ? null : b);
    if (!eligible(b) || !b.scriptSource) continue;
    const lines = linesOf(b.scriptSource);
    const ratio = share(lines);
    if (ratio) shares.set(b, ratio);
    if (lines.length !== 2) continue;
    const slot = binding(lines[0]);
    const timer = /^SHOW\s+TIMER\s*\(\s*(\$\w+)\s*,\s*0\s*\)$/i.exec(lines[1]);
    if (
      slot &&
      timer?.[1] === slot.name &&
      /^LENGTH\s+INSTANCES\s+WHERE\s+ROW\s*=\s*\$THIS_BUTTON$/i.test(slot.value)
    )
      result.set(b.id, {
        operations: [lengthRow(b.name)],
        format: { kind: 'timer', digits: 0 },
      });
  }
  for (const [
    b,
    {
      ids: [x, y],
      numerator,
    },
  ] of shares) {
    const first = ids.get(x),
      second = ids.get(y);
    if (
      !first ||
      !second ||
      first.name === second.name ||
      (numerator === 0 ? first : second) !== b
    )
      continue;
    const peer = numerator === 0 ? second : first;
    if (!eligible(peer)) continue;
    if (peer.scriptSource?.trim()) {
      const other = shares.get(peer);
      if (
        !other ||
        other.ids[0] !== x ||
        other.ids[1] !== y ||
        other.numerator === numerator
      )
        continue;
    }
    result.set(b.id, {
      operations: [
        lengthRow(first.name),
        lengthRow(second.name),
        { kind: 'sum', left: 0, right: 1, unit: 'seconds' },
        { kind: 'divide', left: numerator, right: 2, unit: 'ratio' },
        { kind: 'percent', input: 3, unit: 'percent' },
        { kind: 'round', input: 4, unit: 'percent', digits: 0 },
      ],
    });
  }
  return result;
}

// Hudl Japan Vol. 5: both row references must identify the recording
// button itself. A name is a literal filter, never a script to evaluate.
export function selfLabelRate(
  button: CodeWindowScriptInput,
  ids: ReadonlyMap<string, CodeWindowScriptInput | null>,
  names?: CountNames,
): InstanceCount | undefined {
  const id = button.scriptIdentifier;
  if (!id || ids.get(id) !== button || !button.scriptSource) return;
  const lines = linesOf(button.scriptSource);
  if (lines.length !== 3) return;
  const total = binding(lines[0]);
  const hits = binding(lines[1]);
  if (!total || !hits || total.name.toUpperCase() === hits.name.toUpperCase())
    return;
  const row = /^COUNT\s+INSTANCES\s+WHERE\s+ROW\s*=\s*#"([a-z0-9_]+)"$/i.exec(
    total.value,
  );
  const term =
    /^COUNT\s+LABEL\s+(#)?"([^"\\\x00-\x1f]+)"\s+WHERE\s+ROW\s*=\s*#"([a-z0-9_]+)"$/i.exec(
      hits.value,
    );
  if (row?.[1] !== id || term?.[3] !== id) return;
  const result =
    /^SHOW\s+ROUND\s*\(\s*(\$\w+)\s*\/\s*(\$\w+)\s*\*\s*100\s*,\s*0\s*\)\s*\+\s*"%"$/i.exec(
      lines[2],
    );
  if (!result || result[1] !== hits.name || result[2] !== total.name) return;
  let name = term[2];
  if (term[1]) {
    const target = ids.get(name);
    if (
      !/^[a-z0-9_]+$/i.test(name) ||
      !target?.nativeLabelValueAnchor ||
      !names?.aliasIds?.has(name) ||
      names.label.get(name) !== target.name
    )
      return;
    name = target.name;
  }
  if (!valid(name)) return;
  return {
    kind: 'self',
    tally: { kind: 'occurrences', name },
    labelRate: true,
  };
}
