import type { ScriptTextEffects } from './textProgram';
import { tokenize } from './textProgram';

// Pending is distinct from unknown. Neither can be interpolated as text.
export type Signal = string | null;
export type ReadField = 'name' | 'output' | 'named-output' | 'state';
export type WindowRead = (field: ReadField, key: string) => Signal | undefined;
export interface OutputWindow {
  name: string;
  read: WindowRead;
}
export interface OutputContext {
  name: string;
  source?: OutputWindow;
  snapshot?: OutputWindow;
  linked: Set<string>;
}

type Atom =
  | { type: 'literal' | 'variable'; value: string }
  | { type: 'reference'; field: ReadField; key: string; window?: string };
interface Line {
  type: 'assign' | 'show' | 'rename' | 'renameGroup';
  variable?: string;
  condition?: { key: string; window: string; expected: string };
  atoms: Atom[];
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
      } else if (word(token, 'code')) field = 'named-output';
      else if (token.kind === '@') field = 'output';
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
      if (!window && (field === 'state' || field === 'name')) return;
      atoms.push({ type: 'reference', field, key: key.text, window });
    }
    if (i === tokens.length) return atoms;
    if (tokens[i++].kind !== '+') return;
  }
}

function parseLine(text: string): Line | undefined {
  // The STATE IN WINDOW guard reads a saved Code name. Unknown is not off.
  const match =
    /^if\s*\(\s*button\s+(?:"([^"]+)"|'([^']+)')\s+state\s+in\s+window\s+(?:"([^"]+)"|'([^']+)')\s*=\s*([01])\s*,\s*(.+)\)$/i.exec(
      text,
    );
  const condition = match
    ? {
        key: match[1] ?? match[2],
        window: match[3] ?? match[4],
        expected: match[5],
      }
    : undefined;
  if (condition && (!valid(condition.key) || !valid(condition.window))) return;
  const tokens = tokenize(match ? match[6] : text, 1);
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
  if (condition && (type === 'assign' || type === 'show')) return;
  const atoms = expression(tail);
  if (atoms) return { type, variable, condition, atoms };
}

export function parseOutputPath(source: string): Line[] | undefined {
  if (source.length > 16384) return;
  const lines = source.split(/\r\n?|\n/);
  if (lines.length > 128) return;
  const result: Line[] = [];
  const writes = new Set<string>();
  const defined = new Set<string>();
  const used = new Set<string>();
  for (const raw of lines) {
    const text = raw.trim();
    if (!text || text.startsWith('//')) continue;
    const line = parseLine(text);
    if (!line) return;
    for (const atom of line.atoms) {
      if (atom.type === 'variable') {
        if (!defined.has(atom.value)) return;
        used.add(atom.value);
      }
    }
    if (line.variable) {
      if (
        writes.size ||
        line.variable.toUpperCase() === 'THIS_BUTTON' ||
        [...defined].some(
          (v) => v.toUpperCase() === line.variable?.toUpperCase(),
        )
      )
        return;
      defined.add(line.variable);
    } else {
      if (writes.has(line.type)) return;
      writes.add(line.type);
    }
    result.push(line);
  }
  if (
    !writes.size ||
    defined.size !== used.size ||
    (writes.has('show') && writes.size !== 1)
  )
    return;
  return result;
}

export function evaluatePath(
  lines: Line[],
  local: WindowRead,
  source?: OutputWindow,
): { effects: ScriptTextEffects; value?: Signal } | undefined {
  const effects: ScriptTextEffects = { stateDependent: true };
  const variables = new Map<string, Signal>();
  let origin: string | undefined;
  let waiting = false;
  let show = false;
  for (const line of lines) {
    if (line.condition) {
      if (!source || source.name !== line.condition.window) return;
      const state = source.read('state', line.condition.key);
      if (state === undefined || state === null) return;
      if (state !== line.condition.expected) waiting = true;
      origin ??= 'guard';
    }
    let text = '';
    let pending = false;
    for (const atom of line.atoms) {
      let value: Signal | undefined;
      if (atom.type === 'literal') value = atom.value;
      else if (atom.type === 'variable') value = variables.get(atom.value);
      else if (atom.type === 'reference') {
        if (atom.window && (!source || source.name !== atom.window)) return;
        // Two independent outputs need a proven combination policy.
        const identity = JSON.stringify([atom.window, atom.field, atom.key]);
        if (origin && origin !== 'guard' && origin !== identity) return;
        origin = identity;
        value = atom.window
          ? source?.read(atom.field, atom.key)
          : local(atom.field, atom.key);
      }
      if (value === undefined) return;
      if (value === null) pending = true;
      else text += value;
      if (text.length > 4096) return;
    }
    if (!pending && !valid(text)) return;
    if (line.type === 'assign' && line.variable)
      variables.set(line.variable, pending ? null : text);
    else if (line.type !== 'assign') {
      effects[line.type] = text;
      waiting ||= pending;
      show ||= line.type === 'show';
    }
  }
  if (!origin) return;
  if (waiting)
    return {
      effects: {
        stateDependent: true,
        rename: '',
        inactiveState: {
          writesValue: show || effects.rename !== undefined,
          writesGroup: effects.renameGroup !== undefined,
        },
      },
      value: show ? null : undefined,
    };
  if (show) effects.displayState = true;
  return { effects, value: effects.show };
}
