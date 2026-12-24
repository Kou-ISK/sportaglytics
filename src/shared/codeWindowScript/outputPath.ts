import { fields, colorCommand } from './commandFields';
import { exclusiveWrites, isReservedVariable } from './stateReferences';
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
  type: 'assign' | 'outputColor' | 'show' | 'rename' | 'renameGroup';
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
  const arms = fields(guard.body, 1);
  if (!arms || arms.length > 2) return;
  const yes = parseCommand(arms[0]);
  if (!yes || yes.type === 'assign') return;
  const no = arms.length === 2 ? parseCommand(arms[1]) : undefined;
  if (arms.length === 2 && no?.type !== yes.type) return;
  return { ...yes, condition: guard.condition, alternative: no?.atoms };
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
  const reserve = exclusiveWrites<string, string>();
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
        isReservedVariable(line.variable) ||
        [...defined].some(
          (v) => v.toUpperCase() === line.variable?.toUpperCase(),
        )
      )
        return;
      defined.add(line.variable);
      const [atom] = line.atoms;
      if (
        line.atoms.length === 1 &&
        atom.type === 'reference' &&
        atom.field === 'state' &&
        atom.window
      )
        declarations.set(line.variable, { key: atom.key, window: atom.window });
    } else {
      // A button name alone cannot prove exclusivity across windows.
      const facts = new Map<string, boolean>();
      if (
        !line.alternative &&
        line.condition &&
        line.condition.operator !== 'or'
      ) {
        for (const term of line.condition.terms)
          facts.set(
            JSON.stringify([term.window, term.key]),
            term.expected === '1',
          );
      }
      if (
        (!allowPartitions && writes.has(line.type)) ||
        !reserve(line.type, facts)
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
    !result.some((l) => l.condition && l.type === 'rename')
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

function evaluateGuard(condition: WindowCondition, source?: OutputWindow) {
  // No short circuit: even OR requires every named state to be known.
  const active: boolean[] = [];
  for (const term of condition.terms) {
    const state = selectSource(source, term.window)?.read('state', term.key);
    if (state !== '0' && state !== '1') return;
    active.push(state === term.expected);
  }
  return condition.operator === 'or'
    ? active.some(Boolean)
    : active.every(Boolean);
}

// A numeric counter can be painted but must not become writable text,
// resolve a label name or be used as a state predicate.
export function linkedCountDisplay(
  program: Line[],
  source?: OutputWindow,
): ScriptTextEffects | undefined {
  const lines = program.filter(
    (l) =>
      l.type !== 'outputColor' &&
      !(
        l.type === 'assign' &&
        l.atoms.length === 1 &&
        l.atoms[0].type === 'reference' &&
        l.atoms[0].field === 'state'
      ),
  );
  if (
    !source ||
    !lines.length ||
    lines.length > 2 ||
    lines.some((l) => l.atoms.length !== 1)
  )
    return;
  const last = lines[lines.length - 1];
  if (last?.type !== 'show' || last.condition) return;
  if (
    lines.length === 2 &&
    (lines[0].type !== 'assign' ||
      last.atoms[0].type !== 'variable' ||
      last.atoms[0].value !== lines[0].variable)
  )
    return;
  const ref = lines[0].atoms[0];
  if (
    ref.type !== 'reference' ||
    !ref.window ||
    (ref.field !== 'output' && ref.field !== 'named-output')
  )
    return;
  const count = selectSource(source, ref.window)?.count?.(ref.field, ref.key);
  if (count === undefined || !Number.isSafeInteger(count) || count < 0) return;
  const effects: ScriptTextEffects = {
    show: String(count),
    displayState: true,
  };
  for (const line of program) {
    if (line.type !== 'outputColor') continue;
    const enabled = line.condition
      ? evaluateGuard(line.condition, source)
      : true;
    if (enabled === undefined) return;
    const atom = (enabled ? line.atoms : line.alternative)?.[0];
    if (!atom) continue;
    if (effects.presentation || atom.type !== 'literal') return;
    effects.presentation = { outputColor: atom.value };
  }
  return effects;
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
  const terminal = lines.some(
    (l) => l.type === 'rename' || l.type === 'renameGroup',
  );
  let waiting = false;
  const targets = new Set<Line['type']>();
  for (const line of lines) {
    let enabled = true;
    if (line.condition) {
      const selected = evaluateGuard(line.condition, source);
      if (selected === undefined) return;
      enabled = selected;
      referenced = true;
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
            if (localOrigin && localOrigin !== key) return;
            localOrigin = key;
          }
          referenced = true;
          value = atom.window
            ? selectSource(source, atom.window)?.read(atom.field, atom.key)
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
  for (const key of targets)
    if (key !== 'assign' && key !== 'outputColor' && effects[key] === undefined)
      waiting = true;
  if (waiting)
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
