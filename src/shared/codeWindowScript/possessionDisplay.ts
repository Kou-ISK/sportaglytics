// Hudl "Calculate Possession % with Donut Chart". SHOW publishes the
// numeric result before ROUND and RENAME change only the visible title.
// These parsers never run commands or interpolate file data into a script.
import { binding, linesOf, nameOperand } from './instanceCount';

export type PossessionExpression =
  | { kind: 'rows'; first: string; second: string }
  | { kind: 'remaining'; source: string }
  | { kind: 'share'; first: string; second: string }
  | { kind: 'image'; source: string };

const readOutput = (value: string) =>
  /^@"([^"\\\x00-\x1f]+)"$/.exec(value)?.[1];
const show = (text: string) => /^show\s+(\$\w+)$/i.exec(text)?.[1];

function title(lines: string[], result: string) {
  const round = binding(lines[1]);
  const label = binding(lines[2]);
  return (
    show(lines[0]) === result &&
    round?.name === result &&
    /^round\s*\(\s*(\$\w+)\s*,\s*1\s*\)$/i.exec(round.value)?.[1] === result &&
    label?.name === result &&
    /^(\$\w+)\s*\+\s*"%"$/.exec(label.value)?.[1] === result &&
    /^rename\s+(\$\w+)$/i.exec(lines[3])?.[1] === result
  );
}

export function possessionExpression(
  source: string,
): PossessionExpression | undefined {
  const lines = linesOf(source);
  if (lines.length !== 5 && lines.length !== 10) return;
  const first = binding(lines[0]);
  if (!first) return;
  const remaining = /^100\s*-\s*(.+)$/.exec(first.value);
  if (remaining && lines.length === 5) {
    const input = readOutput(remaining[1]);
    if (input && title(lines.slice(1), first.name))
      return { kind: 'remaining', source: input };
    return;
  }
  const declarations = [first];
  for (const line of lines.slice(1, lines.length === 5 ? 4 : 6)) {
    const entry = binding(line);
    if (
      !entry ||
      declarations.some(
        (d) => d.name.toLowerCase() === entry.name.toLowerCase(),
      )
    )
      return;
    declarations.push(entry);
  }
  const [, second, a, b] = declarations;
  if (
    lines.length === 5 &&
    /^number\s*\(\s*\$this_button\s*\)$/i.test(first.value)
  ) {
    const predicate =
      /^if\s*\(\s*(\$\w+)\s*>=\s*(\$\w+)\s+and\s+(\$\w+)\s*<\s*(\$\w+)\s*,\s*button\s+opacity\s+100\s*,\s*button\s+opacity\s+0\s*\)$/i.exec(
        lines[4],
      );
    const input = readOutput(b.value);
    if (
      input &&
      predicate &&
      predicate[1] === b.name &&
      predicate[3] === b.name &&
      predicate[2] === second.name &&
      predicate[4] === a.name &&
      /^(\$\w+)\s*-\s*0\.5$/.exec(second.value)?.[1] === first.name &&
      /^(\$\w+)\s*\+\s*0\.5$/.exec(a.value)?.[1] === first.name
    )
      return { kind: 'image', source: input };
    return;
  }
  const rows = lines.length === 10;
  const [left, right, total, ratio] = declarations.slice(rows ? 2 : 0);
  const sum = /^(\$\w+)\s*\+\s*(\$\w+)$/.exec(total.value);
  const fraction = /^(\$\w+)\s*\/\s*(\$\w+)\s*\*\s*100$/.exec(ratio.value);
  if (
    !sum ||
    sum[1] !== left.name ||
    sum[2] !== right.name ||
    !fraction ||
    fraction[1] !== left.name ||
    fraction[2] !== total.name
  )
    return;
  if (rows) {
    const operand = (text: string) =>
      /^length\s+instances\s+where\s+row\s*=\s*(\$\w+)$/i.exec(text)?.[1];
    if (
      operand(left.value) !== first.name ||
      operand(right.value) !== second.name ||
      !title(lines.slice(6), ratio.name)
    )
      return;
  } else if (show(lines[4]) !== ratio.name) return;
  const ref = rows ? nameOperand : readOutput;
  const x = ref(first.value),
    y = ref(second.value);
  if (x && y && x !== y)
    return { kind: rows ? 'rows' : 'share', first: x, second: y };
}
