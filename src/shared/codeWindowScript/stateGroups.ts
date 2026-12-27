import { readStateTerm, type StateReference } from './stateReferences';

type Test = StateReference & { recording: boolean };
type Paths = number[][];
export type StateGroup = {
  terms: Test[];
  variables: Set<string>;
  grouped: boolean;
  rest: string;
  yes: Paths;
  no: Paths;
};

// A signed, one-based index tests an operand (+) or its complement (-).
// Split on the first decisive operand. Alternatives never overlap, including
// when two inputs of an OR are both true. No precedence between AND and OR.
export function readStateGroup(
  body: string,
  aliases: ReadonlyMap<string, StateReference>,
  allowNot: boolean,
  selfNames?: ReadonlyMap<string, string>,
): StateGroup | undefined {
  if (body.length > 16384) return;
  let rest = body.trimStart();
  let grouped = false;
  const terms: Test[] = [];
  const seen = new Set<string>();
  const variables = new Set<string>();
  function level(depth: number): Pick<StateGroup, 'yes' | 'no'> | undefined {
    if (depth > 7) return;
    let join: 'and' | 'or' | undefined;
    let yes: Paths = [],
      no: Paths = [];
    while (terms.length < 32) {
      let part: Pick<StateGroup, 'yes' | 'no'> | undefined;
      let delimiter: string;
      if (rest.startsWith('(')) {
        grouped = true;
        rest = rest.slice(1).trimStart();
        part = level(depth + 1);
        const after = /^(and\b|or\b|,|\))\s*/i.exec(rest);
        if (!part || !after) return;
        delimiter = after[1].toLowerCase();
        rest = rest.slice(after[0].length);
      } else {
        const item = readStateTerm(rest, aliases, selfNames, allowNot, true);
        if (!item) return;
        const key = item.term.by + ':' + item.term.key;
        if (seen.has(key)) return;
        seen.add(key);
        if (item.variable) variables.add(item.variable);
        const index = terms.push(item.term);
        part = { yes: [[index]], no: [[-index]] };
        delimiter = item.operator;
        rest = item.rest.trimStart();
      }
      const cross = (left: Paths, right: Paths) =>
        left.flatMap((a) => right.map((b) => [...a, ...b]));
      if (!join) ({ yes, no } = part);
      else if (join === 'and') {
        if (
          yes.length * part.yes.length > 32 ||
          no.length + yes.length * part.no.length > 32
        )
          return;
        no.push(...cross(yes, part.no));
        yes = cross(yes, part.yes);
      } else {
        if (
          no.length * part.no.length > 32 ||
          yes.length + no.length * part.yes.length > 32
        )
          return;
        yes.push(...cross(no, part.yes));
        no = cross(no, part.no);
      }
      if (delimiter === (depth ? ')' : ',')) return { yes, no };
      if (
        (delimiter !== 'and' && delimiter !== 'or') ||
        (join && delimiter !== join)
      )
        return;
      join = delimiter;
    }
  }
  const result = level(0);
  if (result) return { terms, variables, grouped, rest, ...result };
}

export function matchesStatePaths(
  paths: Paths,
  values: readonly boolean[],
): boolean {
  return paths.some((path) =>
    path.every((n) => values[Math.abs(n) - 1] === n > 0),
  );
}

export function conditionsFor(group: StateGroup, side: 'yes' | 'no'): Test[][] {
  return group[side].map((path) =>
    path.map((n) => {
      const term = group.terms[Math.abs(n) - 1];
      return n > 0 ? term : { ...term, recording: !term.recording };
    }),
  );
}
