import { fields, colorCommand } from './commandFields';
import { isReservedVariable } from './stateReferences';
import { windowGuard, type WindowCondition } from './windowCondition';
import type { ScriptTextEffects } from './textProgram';
import { tokenize } from './textProgram';

// Pending is distinct from unknown. Neither can be interpolated as text.
export type Signal = string | null;
export type ReadField =
  | 'identifier'
  | 'name'
  | 'output'
  | 'named-output'
  | 'state';
export type WindowRead = (field: ReadField, key: string) => Signal | undefined;
export interface OutputWindow {
  name: string;
  peers?: readonly OutputWindow[];
  read: WindowRead;
  // A number is only valid as the complete display. Never coerce a count
  // into text, interpolate it, or use it to select a label.
  count?: (field: 'output' | 'named-output', key: string) => number | undefined;
}
export interface OutputContext {
  name: string;
  source?: OutputWindow;
  snapshot?: OutputWindow;
  counts?: ReadonlyMap<string, number>;
  linked: Set<string>;
}

type Atom =
  | { type: 'literal' | 'variable'; value: string }
  | { type: 'reference'; field: ReadField; key: string; window?: string };
interface Line {
  type: 'assign' | 'exit' | 'outputColor' | 'show' | 'rename' | 'renameGroup';
  variable?: string;
  condition?: WindowCondition;
  atoms: Atom[];
  alternative?: Atom[];
}

const valid = (s: string) =>
  !!s.trim() && s.length <= 4096 && !/[\\\x00-\x1f]/.test(s);
type Token = Extract<
  ReturnType<typeof tokenize>,
  { ok: true }
>['value'][number];
const word = (t: Token | undefined, value: string) =>
  t?.kind === 'word' && t.text === value;

// The fallback is deliberately smaller than the general text grammar.
// Parse whole lines, never splice a button's output into script source.
function expression(tokens: Token[]): Atom[] | undefined {
  const atoms: Atom[] = [];
  let i = 0;
  while (i < tokens.length) {
    if (atoms.length >= 32) return;
    const token = tokens[i++];
    if (token.kind === 'variable' || token.kind === 'string') {
      if (/[\\\x00-\x1f]/.test(token.text)) return;
      atoms.push({
        type: token.kind === 'string' ? 'literal' : 'variable',
        value: token.text,
      });
    } else {
      let field: ReadField;
      if (word(token, 'button')) {
        field = word(tokens[i], 'name') ? 'name' : 'output';
        if (field === 'name') i++;
      } else if (word(token, 'code')) {
        field = word(tokens[i], 'id') ? 'identifier' : 'named-output';
        if (field === 'identifier') i++;
      } else if (token.kind === '@') field = 'output';
      else return;
      const key = tokens[i++];
      if (key?.kind !== 'string' || !valid(key.text)) return;
      if (
        word(token, 'button') &&
        field === 'output' &&
        word(tokens[i], 'state')
      ) {
        i++;
        field = 'state';
      }
      let window: string | undefined;
      if (word(tokens[i], 'in') && word(tokens[i + 1], 'window')) {
        if (token.kind === '@') return;
        const owner = tokens[i + 2];
        if (owner?.kind !== 'string' || !valid(owner.text)) return;
        window = owner.text;
        i += 3;
      }
      if (
        !window &&
        (field === 'state' || field === 'name' || field === 'identifier')
      )
        return;
      atoms.push({ type: 'reference', field, key: key.text, window });
    }
    if (i === tokens.length) return atoms;
    if (tokens[i++].kind !== '+') return;
  }
}

function parseCommand(text: string): Line | undefined {
  const color = colorCommand(text);
  if (color?.key === 'outputColor')
    return {
      type: 'outputColor',
      atoms: [{ type: 'literal', value: color.value }],
    };
  const tokens = tokenize(text, 1);
  if (!tokens.ok) return;
  const [head, ...tail] = tokens.value;
  if (!head) return;
  let type: Line['type'];
  let variable: string | undefined;
  if (head.kind === 'variable' && tail[0]?.kind === '=') {
    variable = head.text;
    type = 'assign';
    tail.shift();
  } else if (word(head, 'show')) type = 'show';
  else if (word(head, 'rename')) {
    type = word(tail[0], 'group') ? 'renameGroup' : 'rename';
    if (type === 'renameGroup') tail.shift();
  } else return;
  const atoms = expression(tail);
  if (atoms) return { type, variable, atoms };
}

function parseLine(
  text: string,
  declarations: ReadonlyMap<string, { key: string; window: string }>,
  allowStateNot: boolean,
): Line | undefined {
  const guard = windowGuard(text, declarations, allowStateNot);
  if (!guard) return parseCommand(text);
  if (/^exit$/i.test(guard.body.trim()))
    return { type: 'exit', condition: guard.condition, atoms: [] };
  const arms = fields(guard.body, 1);
  if (!arms || arms.length > 2) return;
  const yes = parseCommand(arms[0]);
  if (!yes) return;
  const no = arms.length === 2 ? parseCommand(arms[1]) : undefined;
  if (arms.length === 2 && no?.type !== yes.type) return;
  // A selected value is data, not a dynamically chosen state address.
  // Both arms must initialize the very same fresh variable. Resolve both
  // inputs even when the current window state only selects one of them.
  if (yes.type === 'assign' && (!no || !yes.variable ||
      yes.variable !== no.variable ||
      [...yes.atoms, ...no.atoms].some(a => a.type === 'reference' && a.field === 'state')))
    return;
  return { ...yes, condition: guard.condition, alternative: no?.atoms };
}

// Simultaneous writes have no documented ordering. An OR has one
// alternative per term; an AND has one alternative containing all terms.
// Compare each pair independently, without expanding a global truth table.
function partitions(line: Line) {
  if (!line.condition || line.alternative) return [[]];
  const { terms, paths } = line.condition;
  return paths.map(path => path.map(index => terms[index]));
}

function disjoint(left: Line, right: Line): boolean {
  return partitions(left).every((a) =>
    partitions(right).every((b) =>
      a.some((x) =>
        b.some(
          (y) =>
            x.window === y.window &&
            x.key === y.key &&
            x.expected !== y.expected,
        ),
      ),
    ),
  );
}

export function parseOutputPath(
  source: string,
  allowPartitions = false,
  allowStateNot = false,
): Line[] | undefined {
  if (source.length > 16384) return;
  const lines = source.split(/\r\n?|\n/);
  if (lines.length > 128) return;
  const result: Line[] = [];
  const declarations = new Map<string, { key: string; window: string }>();
  const writes = new Set<string>();
  const choices = new Set<string>();
  let exit = false;
  const defined = new Set<string>();
  const used = new Set<string>();
  for (const raw of lines) {
    const text = raw.trim();
    if (!text || text.startsWith('//')) continue;
    const line = parseLine(text, declarations, allowStateNot);
    if (!line) return;
    for (const term of line.condition?.terms ?? [])
      if (term.variable) used.add(term.variable);
    for (const atom of [...line.atoms, ...(line.alternative ?? [])]) {
      if (atom.type === 'variable') {
        if (!defined.has(atom.value)) return;
        used.add(atom.value);
      }
    }
    if (line.variable) {
      if (
        writes.size ||
        exit ||
        isReservedVariable(line.variable) ||
        [...defined].some(
          (v) => v.toUpperCase() === line.variable?.toUpperCase(),
        )
      )
        return;
      defined.add(line.variable);
      if (line.condition) choices.add(line.variable);
      const [atom] = line.atoms;
      if (
        line.atoms.length === 1 &&
        atom.type === 'reference' &&
        atom.field === 'state' &&
        atom.window
      )
        declarations.set(line.variable, { key: atom.key, window: atom.window });
    } else if (line.type === 'exit') {
      if (exit || writes.size) return;
      exit = true;
    } else {
      if (
        writes.has(line.type) &&
        (!allowPartitions ||
          result.some(
            (prev) => prev.type === line.type && !disjoint(prev, line),
          ))
      )
        return;
      writes.add(line.type);
    }
    result.push(line);
  }
  if (!writes.size || defined.size !== used.size) return;
  if (
    writes.has('outputColor') &&
    (!writes.has('show') ||
      !result.some(
        (l) =>
          l.condition ||
          l.atoms.some((a) => a.type === 'reference' && a.window),
      ))
  )
    return;
  // A combined projection is a terminal in a linked reader. Never
  // promote an arbitrary local RENAME + SHOW into a text provider.
  if (
    writes.has('show') &&
    (writes.has('rename') || writes.has('renameGroup')) &&
    !exit &&
    !result.some((l) => l.type === 'rename' && (l.condition ||
      l.atoms.some(a => a.type === 'variable' && choices.has(a.value))))
  )
    return;
  return result;
}

// Never search other packages, fall back to a different window or resolve
// through another writer's own dependencies. A name must be unique.
function selectSource(source: OutputWindow | undefined, name: string) {
  if (!source) return;
  let result = source.name === name ? source : undefined;
  for (const peer of source.peers ?? []) {
    if (peer.name !== name) continue;
    if (result) return;
    result = peer;
  }
  return result;
}

// Read each window/name pair once for this evaluation, including aliases,
// opposite branches and separate SHOW / OUTPUT COLOR statements.
function stateSnapshot(source?: OutputWindow) {
  const values = new Map<string, Signal | undefined>();
  return (name: string, key: string) => {
    const address = JSON.stringify([name, key]);
    if (!values.has(address))
      values.set(address, selectSource(source, name)?.read('state', key));
    return values.get(address);
  };
}

function evaluateGuard(condition: WindowCondition, read: ReturnType<typeof stateSnapshot>) {
  // No short circuit: even OR requires every named state to be known.
  const active: boolean[] = [];
  for (const term of condition.terms) {
    const state = read(term.window, term.key);
    if (state !== '0' && state !== '1') return;
    active.push(state === term.expected);
  }
  return condition.paths.some(path => path.every(index => active[index]));
}

// A numeric counter can be painted but must not become writable text,
// resolve a label name or be used as a state predicate.
export function linkedCountDisplay(
  program: Line[],
  source?: OutputWindow,
): ScriptTextEffects | undefined {
  if (!source) return;
  const counts = new Map<string, number>();
  const state = stateSnapshot(source);
  let stopped = false;
  let selected: number | undefined;
  let color: string | undefined;
  function countOf(atoms: Atom[]): number | undefined {
    if (atoms.length !== 1) return;
    const [a] = atoms;
    if (a.type === 'variable') return counts.get(a.value);
    if (
      a.type !== 'reference' ||
      !a.window ||
      (a.field !== 'output' && a.field !== 'named-output')
    )
      return;
    const count = selectSource(source, a.window)?.count?.(a.field, a.key);
    return count !== undefined && Number.isSafeInteger(count) && count >= 0
      ? count
      : undefined;
  }
  for (const line of program) {
    const enabled = line.condition
      ? evaluateGuard(line.condition, state)
      : true;
    if (enabled === undefined) return;
    if (line.type === 'exit') {
      stopped = enabled;
      continue;
    }
    if (line.type === 'outputColor') {
      const atom = (enabled ? line.atoms : line.alternative)?.[0];
      if (!atom) continue;
      if (color !== undefined || atom.type !== 'literal') return;
      color = atom.value;
      continue;
    }
    if (line.type !== 'assign' && line.type !== 'show') return;
    const atom = line.atoms[0];
    if (
      line.type === 'assign' &&
      line.atoms.length === 1 &&
      atom.type === 'reference' &&
      atom.field === 'state' &&
      atom.window
    ) {
      const value = state(atom.window, atom.key);
      if (value !== '0' && value !== '1') return;
      continue;
    }
    const yes = countOf(line.atoms);
    const no = line.alternative && countOf(line.alternative);
    if (yes === undefined || (line.alternative && no === undefined)) return;
    const current = enabled ? yes : no;
    if (line.type === 'assign') {
      if (!line.variable || current === undefined) return;
      counts.set(line.variable, current);
      continue;
    }
    if (current === undefined) continue;
    if (selected !== undefined) return;
    selected = current;
  }
  if (selected === undefined || stopped) return;
  return {
    show: String(selected),
    displayState: true,
    ...(color ? { presentation: { outputColor: color } } : {}),
  };
}

export function evaluatePath(
  lines: Line[],
  local: WindowRead,
  source?: OutputWindow,
): { effects: ScriptTextEffects; value?: Signal } | undefined {
  const effects: ScriptTextEffects = { stateDependent: true };
  const variables = new Map<string, Signal>();
  let referenced = false;
  let localOrigin: string | undefined;
  const state = stateSnapshot(source);
  let stopped = false;
  const terminal = lines.some(
    (l) => l.type === 'rename' || l.type === 'renameGroup',
  );
  let waiting = false;
  const targets = new Set<'rename' | 'renameGroup' | 'show'>();
  for (const line of lines) {
    let enabled = true;
    if (line.condition) {
      const selected = evaluateGuard(line.condition, state);
      if (selected === undefined) return;
      enabled = selected;
      referenced = true;
    }
    if (line.type === 'exit') {
      stopped = enabled;
      continue;
    }
    // Validate both arms against the same snapshot. A missing source
    // invalidates the whole program even when its branch is not selected.
    function resolve(atoms: Atom[]): Signal | undefined {
      let text = '';
      let pending = false;
      for (const atom of atoms) {
        let value: Signal | undefined;
        if (atom.type === 'literal') value = atom.value;
        else if (atom.type === 'variable') value = variables.get(atom.value);
        else if (atom.type === 'reference') {
          // Each scalar comes from this evaluation's immutable snapshots.
          // No lookup by projected name, arithmetic or implicit coercion.
          if (!atom.window) {
            const key = JSON.stringify([atom.field, atom.key]);
            // Multiple immutable operands are safe in a scoped reader:
            // only completed providers from the preceding layer are visible.
            if (!source && localOrigin && localOrigin !== key) return;
            localOrigin = key;
          }
          referenced = true;
          value = atom.window
            ? atom.field === 'state'
              ? state(atom.window, atom.key)
              : selectSource(source, atom.window)?.read(atom.field, atom.key)
            : local(atom.field, atom.key);
        }
        if (value === undefined) return;
        if (value === null) pending = true;
        else text += value;
        if (text.length > 4096) return;
      }
      if (!pending && !valid(text)) return;
      return pending ? null : text;
    }
    const yes = resolve(line.atoms);
    const no = line.alternative && resolve(line.alternative);
    if (yes === undefined || (line.alternative && no === undefined)) return;
    const value = enabled ? yes : no;
    if (line.type === 'assign') {
      if (!line.variable || value === undefined) return;
      variables.set(line.variable, value);
    } else if (line.type === 'outputColor') {
      if (value !== undefined) {
        if (!value || effects.presentation) return;
        effects.presentation = { outputColor: value };
      }
    } else {
      targets.add(line.type);
      if (value === undefined) continue;
      if (effects[line.type] !== undefined) return;
      effects[line.type] = value ?? '';
      waiting ||= value === null;
    }
  }
  if (!referenced) return;
  // An absent SHOW branch or an idle source must never make a label
  // writable. A mixed terminal is not a relay, even when it displays text.
  const show = targets.has('show');
  if (terminal && show && !source) return;
  for (const key of targets) if (effects[key] === undefined) waiting = true;
  if (waiting || stopped)
    return {
      effects: {
        stateDependent: true,
        rename: '',
        inactiveState: {
          writesValue: show || targets.has('rename'),
          writesGroup: targets.has('renameGroup'),
        },
      },
      value: show && !terminal ? null : undefined,
    };
  if (show) effects.displayState = true;
  return { effects, value: terminal ? undefined : effects.show };
}
