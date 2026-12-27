import { boundLabelRow } from './labelSets';
import { binding, linesOf, qualifiedRow, type InstanceCount } from './instanceCount';

// Complete read-only programs from the Hudl box score and play-type
// walkthroughs. A pair proves the selection, never the button's action type.
export function parseMovieOutput(
  source: string,
  titles: ReadonlyMap<string, string>,
): InstanceCount | undefined {
  const lines = linesOf(source);
  const timed=timerMovie(lines);
  if (timed) return timed;
  if (lines.length < 3 || lines.length>18) return;
  const query = /^show\s+count\s+(.+)$/i.exec(lines.at(-2)!)?.[1];
  if (query && /^show\s+(.+)$/i.exec(lines.at(-1)!)?.[1] === query) {
    const row = boundLabelRow(lines.slice(0,-2), query);
    if (row) return row;
  }
  if (lines.length !== 3 && lines.length !== 6) return;
  // Code & Report Events, Make Movie by period. The literal selection
  // for SHOW must be identical to the one counted, including the row.
  const assignment = lines.length === 3 && binding(lines[0]);
  if (assignment && /^count[ \t]/i.test(assignment.value)) {
    const expr = assignment.value.replace(/^count[ \t]+/i, '');
    if (/^show[ \t]+(\$\w+)$/i.exec(lines[1])?.[1] !== assignment.name ||
        /^show[ \t]+(.+)$/i.exec(lines[2])?.[1] !== expr) return;
    return qualifiedRow(expr);
  }
  const first = lines.at(-2)!;
  const last = lines.at(-1)!;
  const count = /^SHOW[ \t]+COUNT[ \t]+(.+)$/i;
  const show = /^SHOW[ \t]+(.+)$/i;
  const reverse = count.test(last);
  const expression = count.exec(reverse ? last : first)?.[1];
  if (!expression || show.exec(reverse ? first : last)?.[1] !== expression)
    return;

  if (lines.length === 3) {
    const player = binding(lines[0]);
    if (!player) return;
    const id =
      /^BUTTON[ \t]+NAME[ \t]+(?:"([^"\\\x00-\x1f]+)"|“([^“”\\\x00-\x1f]+)”)$/i.exec(
        player.value,
      );
    if (!id) return;
    const row = titles.get(id[1] ?? id[2]);
    if (!row || !expression.startsWith('(')) return;
    const terms: string[] = [];
    const label = /[ \t]*LABEL[ \t]+"([^"\\\x00-\x1f]+)"[ \t]*/iy;
    const or = /OR[ \t]+/iy;
    let pos = 1;
    do {
      label.lastIndex = pos;
      const value = label.exec(expression)?.[1];
      if (!value?.trim() || value.length > 4096 || terms.length >= 16) return;
      terms.push(value);
      pos = label.lastIndex;
      if (expression[pos] === ')') break;
      or.lastIndex = pos;
      if (!or.test(expression)) return;
      pos = or.lastIndex;
    } while (pos < expression.length);
    const suffix = /^\)[ \t]+WHERE[ \t]+ROW[ \t]*=[ \t]*(\$\w+)$/i.exec(
      expression.slice(pos),
    );
    if (terms.length < 2 || suffix?.[1] !== player.name) return;
    const [left, right, ...more] = terms;
    return {
      kind: 'row',
      row,
      labels: { operator: 'or', left, right, ...(more.length && { more }) },
    };
  }

  // Legacy play type: two label variables and one row variable. Bind
  // quoted literals as data. Never interpolate them into executable text.
  const selection = binding(lines[3]);
  if (!selection || selection.name !== expression) return;
  const refs =
    /^(\$\w+)[ \t]+AND[ \t]+(\$\w+)[ \t]+WHERE[ \t]+ROW[ \t]*=[ \t]*(\$\w+)$/i.exec(
      selection.value,
    );
  if (!refs || new Set(refs.slice(1)).size !== 3) return;
  const seen = new Set([selection.name.toUpperCase()]);
  const literals = new Map<string, string>();
  for (const line of lines.slice(0, 3)) {
    const entry = binding(line);
    if (!entry || seen.has(entry.name.toUpperCase())) return;
    const value = /^"([^"\\\x00-\x1f]+)"$/.exec(entry.value)?.[1];
    if (!value?.trim() || value.length > 4096) return;
    seen.add(entry.name.toUpperCase());
    literals.set(entry.name, value);
  }
  const [left, right, row] = refs.slice(1).map((key) => literals.get(key));
  if (left && right && row)
    return { kind: 'row', row, labels: { operator: 'and', left, right } };
}

// Run Timer & Count Instances, Make Movie #1–4. The last SHOW is
// explicitly the first label set, not the scoped intersection counted.
// Never drop a predicate from an arbitrary SHOW or execute an extra line.
function timerMovie(lines:string[]):InstanceCount|undefined {
  if(lines.length!==3 && lines.length!==4)return;
  const declared=lines.slice(0,-2);
  const first=binding(declared[0]);
  const label=first && /^label\s+"([^"\\\x00-\x1f]+)"$/i.exec(first.value)?.[1];
  if(!first || !label || /^show\s+(\$\w+)$/i.exec(lines.at(-1)!)?.[1]!==first.name)return;
  let expression=/^show\s+count\s+(.+)$/i.exec(lines.at(-2)!)?.[1];
  if(!expression)return;
  const literal=/^label\s+"([^"\\\x00-\x1f]+)"(\s+where\s+row\s*=.+)$/i.exec(expression);
  // Only join a validated identifier to the unchanged suffix, never label text.
  if(literal && literal[1]===label)expression=first.name+literal[2];
  const query=boundLabelRow(declared,expression);
  if(!query || query.labels?.left!==label)return;
  return {...query,movieLabel:label};
}
