import type { TextReader } from './buttonText';
import type { ScriptTextEffects } from './textProgram';
import type { CodeWindowScriptInput as Input } from './resolveNames';
import { binding, linesOf } from './instanceCount';
import {
  readStateDeclaration,
  readStateTerm,
  type stateIndex,
  type StateReference,
} from './stateReferences';

// Render-only effects never become authored fields, recording names or input
// to another script. The source order of the canvas stays intact.
export type ButtonPresentation = {
  layer?: 'front' | 'back';
  opacity?: number;
  color?: string;
  titleColor?: string;
  outputColor?: string;
  output?: string;
};

type Command =
  | {
      [K in keyof ButtonPresentation]-?: {
        key: K;
        value: NonNullable<ButtonPresentation[K]>;
      };
    }[keyof ButtonPresentation]
  | { key: 'rename' | 'renameGroup'; value: string }
  | { key: 'exit'; value: true };
type Value = string | number;
type Index = ReturnType<typeof stateIndex<Input>>;
const valid = (s: string) =>
  !!s.trim() && s.length <= 4096 && !/[\\\x00-\x1f]/.test(s);

// Split IF fields without turning quoted commas or a percentage tuple
// into another command. Each operand must still match its entire grammar.
function fields(text: string) {
  let quote = '',
    start = 0,
    depth = 0;
  const result: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (quote === c) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(' && ++depth > 1) return;
    else if (c === ')' && --depth < 0) return;
    else if (c === ',' && !depth) {
      if (result.length >= 2) return;
      result.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  result.push(text.slice(start).trim());
  if (!depth && !quote && result.length >= 2 && result.every(Boolean))
    return result;
}

function command(
  text: string,
  read: (s: string) => Value | undefined,
): Command | undefined {
  const move = /^MOVE[ \t]+BUTTON[ \t]+(FRONT|BACK)$/i.exec(text);
  if (move)
    return {
      key: 'layer',
      value: move[1].toLowerCase() === 'front' ? 'front' : 'back',
    };
  if (/^EXIT$/i.test(text)) return { key: 'exit', value: true };
  const label = /^RENAME[ \t]+(GROUP[ \t]+)?(.+)$/i.exec(text);
  if (label) {
    const value = read(label[2]);
    if (typeof value !== 'string' || !valid(value) || value !== value.trim())
      return;
    return { key: label[1] ? 'renameGroup' : 'rename', value };
  }
  const show = /^SHOW[ \t]+(.+)$/i.exec(text);
  if (show) {
    const prefix =
      /^(?:"([^"\\\x00-\x1f]*)"|'([^'\\\x00-\x1f]*)')[ \t]*\+[ \t]*(\$BUTTON_ID)$/i.exec(
        show[1],
      );
    if (prefix) {
      const id = read(prefix[3]);
      if (typeof id !== 'string') return;
      const value = (prefix[1] ?? prefix[2]) + id;
      if (valid(value)) return { key: 'output', value };
      return;
    }
    const value = read(show[1]);
    if (value !== undefined) return { key: 'output', value: String(value) };
    return;
  }
  const opacity = /^BUTTON[ \t]+OPACITY[ \t]+(\d{1,3})$/i.exec(text);
  if (opacity && Number(opacity[1]) <= 100)
    return { key: 'opacity', value: Number(opacity[1]) / 100 };
  const color = /^(BUTTON|TEXT|OUTPUT)[ \t]+COLOR[ \t]*\(([\d, \t]+)\)$/i.exec(
    text,
  );
  if (!color) return;
  const target = color[1].toUpperCase();
  const parts = color[2].split(',').map((p) => p.trim());
  if (parts.length !== 3 && (parts.length !== 4 || target === 'OUTPUT')) return;
  if (!parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 100)) return;
  const [r, g, b, a = 100] = parts.map(Number);
  // TEXT COLOR publishes R,B,G whereas OUTPUT COLOR specifies R,G,B.
  // Only accept title colors invariant to that discrepancy.
  if (target === 'TEXT' && g !== b) return;
  const rgb = [r, g, b].map((n) => Math.round((n * 255) / 100)).join(', ');
  const value =
    a === 100 ? 'rgb(' + rgb + ')' : 'rgba(' + rgb + ', ' + a / 100 + ')';
  return {
    key:
      target === 'TEXT'
        ? 'titleColor'
        : target === 'BUTTON'
          ? 'color'
          : 'outputColor',
    value,
  };
}

// The presentation and the label it identifies are compiled together.
// The returned fields are ephemeral. Neither output nor a displayed title
// becomes an anchor for other programs.
export function readButtonEffects(
  self: Input,
  index: Index,
  textFor?: TextReader,
  verifiedState?: (
    target: Input,
    by: StateReference['by'],
  ) => boolean | undefined,
): ScriptTextEffects | undefined {
  const scope = self.decorative ? 'native' : self.textScope;
  if (
    !scope ||
    !self.scriptSource ||
    (!self.decorative && self.skipEvaluation) ||
    (self.scriptIdentifier && index.id.get(self.scriptIdentifier) !== self)
  )
    return;
  const lines = linesOf(self.scriptSource).filter(
    (line) => !line.startsWith('//'),
  );
  if (!lines.length || lines.length > 20) return;
  let readIdentifier = false;
  const vars = new Map<string, Value>();
  const declared = new Set<string>();
  const used = new Set<string>();
  const targets = new Set<Command['key']>();
  const result: ButtonPresentation = {};
  const writes: Pick<ScriptTextEffects, 'rename' | 'renameGroup'> = {};
  const aliases = new Map<string, StateReference>();
  let readsSelf = false;
  let readsArtwork = false;
  const stable = (b?: Input | null) =>
    b &&
    b !== self &&
    !b.scriptSource?.trim() &&
    ((b.textScope === scope && !b.skipEvaluation) ||
      (scope === 'native' && b.decorative)) &&
    (!b.scriptIdentifier || index.id.get(b.scriptIdentifier) === b) &&
    valid(b.name)
      ? b
      : undefined;
  const state = (by: 'id' | 'name', key: string) => {
    const b = index[by].get(key);
    if (
      !b ||
      b === self ||
      (b.scriptIdentifier && index.id.get(b.scriptIdentifier) !== b)
    )
      return;
    // Only an explicit local Toggle may cross an exclusive edge. No
    // native endpoint inherits this privilege from a numeric role.
    if (
      scope === 'local' &&
      by === 'id' &&
      b.localSwitch &&
      !b.native &&
      !b.scriptSource &&
      typeof b.recording === 'boolean'
    )
      return Number(b.recording);
    if (stable(b) && typeof b.recording === 'boolean')
      return Number(b.recording);
    if (
      scope !== 'native' ||
      !b.native ||
      b.textScope !== scope ||
      b.skipEvaluation ||
      !b.nativeCode
    )
      return;
    const confirmed = verifiedState?.(b, by);
    return confirmed === undefined ? undefined : Number(confirmed);
  };
  function atom(s: string, segment = false): Value | undefined {
    if (/^\$BUTTON_ID$/i.test(s)) {
      readIdentifier = true;
      return self.scriptIdentifier && valid(self.scriptIdentifier)
        ? self.scriptIdentifier
        : undefined;
    }
    if (
      /^\$THIS_BUTTON$/i.test(s) ||
      /^\([ \t]*\$THIS_BUTTON[ \t]*\)$/i.test(s)
    ) {
      readsSelf = true;
      return valid(self.presentationTitle ?? self.name)
        ? (self.presentationTitle ?? self.name)
        : undefined;
    }
    if (vars.has(s)) {
      used.add(s);
      return vars.get(s);
    }
    const literal = /^(?:"([^"]+)"|'([^']+)')$/.exec(s);
    if (literal) {
      const value = literal[1] ?? literal[2];
      return valid(value) || (segment && /^ +$/.test(value)) ? value : undefined;
    }
    const reference =
      /^(?:(BUTTON[ \t]+|@[ \t]*)|CODE[ \t]+(?:(ID)[ \t]+)?)(?:"([^"]+)"|'([^']+)')$/i.exec(
        s,
      );
    if (reference) {
      const key = reference[3] ?? reference[4];
      const result = textFor?.(
        reference[1]
          ? 'button-output'
          : reference[2]
            ? 'code-id'
            : 'code-output',
        key,
        1,
      );
      return result?.ok ? result.value : undefined;
    }
    const name =
      /^(?:#|BUTTON[ \t]+NAME[ \t]+(?:#[ \t]*)?)(?:"([^"]+)"|'([^']+)')$/i.exec(
        s,
      );
    if (name) {
      const target = stable(index.id.get(name[1] ?? name[2]));
      if (target?.decorative) readsArtwork = true;
      const value = target?.presentationTitle ?? target?.name;
      return value && valid(value) ? value : undefined;
    }
  }
  // Scan the authored expression before evaluating anything. In particular,
  // a '+' or a quote in an output cannot add instructions to this program.
  function read(s: string): Value | undefined {
    if (!s.includes('+')) return atom(s);
    let start = 0,
      quote = '',
      text = '',
      count = 0;
    for (let i = 0; i <= s.length; i++) {
      const c = s[i];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '+' || i === s.length) {
        if (++count > 32) return;
        const value = atom(s.slice(start, i).trim(), true);
        if (typeof value !== 'string') return;
        text += value;
        if (text.length > 4096) return;
        start = i + 1;
      }
    }
    return !quote && valid(text) ? text : undefined;
  }
  // AND/OR may group a flat list. Reject mixed operators rather than
  // invent precedence. Resolve every operand, including false branches.
  function guard(s: string) {
    let rest = s + ',';
    let operator: string | undefined;
    const seen = new Set<Input>();
    const matches: boolean[] = [];
    for (let n = 0; n < 32; n++) {
      const parsed = readStateTerm(rest, aliases);
      if (!parsed) return;
      const { term, variable } = parsed;
      const ref = index[term.by].get(term.key);
      const value = state(term.by, term.key);
      if (!ref || seen.has(ref) || value === undefined) return;
      seen.add(ref);
      if (variable) used.add('$' + variable);
      matches.push(value === Number(term.recording));
      if (parsed.operator === ',') {
        if (parsed.rest) return;
        return operator === 'or'
          ? matches.some(Boolean)
          : matches.every(Boolean);
      }
      if (operator && operator !== parsed.operator) return;
      operator = parsed.operator;
      rest = parsed.rest;
    }
  }
  function comparison(s: string): boolean | undefined {
    const cmp = /^(\$[A-Za-z][\w]*)[ \t]*(!=|=|<|>)[ \t]*(.+)$/.exec(s);
    if (!cmp) return;
    const left = read(cmp[1]);
    const right = /^[01]$/.test(cmp[3]) ? Number(cmp[3]) : read(cmp[3]);
    if (
      left === undefined ||
      right === undefined ||
      typeof left !== typeof right
    )
      return;
    if (cmp[2] === '=') return left === right;
    if (cmp[2] === '!=') return left !== right;
    if (typeof left === 'number' && typeof right === 'number')
      return cmp[2] === '<' ? left < right : left > right;
  }

  let stopped = false,
    hidden = false;
  for (const line of lines) {
    const entry = binding(line);
    if (entry) {
      const canonical = entry.name.toUpperCase();
      if (canonical === '$BUTTON_ID' || targets.size || declared.has(canonical))
        return;
      const alias = readStateDeclaration(line);
      const value = alias
        ? state(alias.reference.by, alias.reference.key)
        : read(entry.value);
      if (value === undefined) return;
      if (alias) aliases.set(alias.variable, alias.reference);
      declared.add(canonical);
      vars.set(entry.name, value);
      continue;
    }
    const test = /^IF[ \t]*\((.+)\)$/i.exec(line);
    const args = test ? fields(test[1]) : undefined;
    if (test && !args) return;
    const guarded = args ? guard(args[0]) : undefined;
    const enabled = args ? (guarded ?? comparison(args[0])) : true;
    if (enabled === undefined) return;
    const yes = command(args ? args[1] : line, read);
    const no = args?.[2] ? command(args[2], read) : undefined;
    if (!yes || (args?.[2] && no?.key !== yes.key) || targets.has(yes.key))
      return;
    if (yes.key === 'rename' || yes.key === 'renameGroup') {
      if (
        guarded === undefined ||
        !self.stateLabel ||
        self.decorative ||
        (self.native && !self.nativeLabelValueAnchor)
      )
        return;
    }
    if (yes.key === 'exit' && (!args || no || line === lines[lines.length - 1]))
      return;
    if (yes.key === 'opacity' && (!yes.value || no?.value === 0)) hidden = true;
    targets.add(yes.key);
    const action = enabled ? yes : no;
    // Validate unreachable rows too. EXIT cannot conceal an unsupported
    // command or authorize a partial program.
    if (!action || stopped) continue;
    if (action.key === 'exit') stopped = true;
    else if (action.key === 'rename' || action.key === 'renameGroup')
      writes[action.key] = action.value;
    else Object.assign(result, { [action.key]: action.value });
  }
  if (
    used.size !== vars.size ||
    (hidden && !self.decorative) ||
    (targets.has('outputColor') && !targets.has('output')) ||
    // Leave pre-existing STATE/opacity and SHOW programs with their own
    // strict readers. A failed bind there must not grant a recording route.
    (!readIdentifier &&
      !targets.has('layer') &&
      !targets.has('titleColor') &&
      !targets.has('exit'))
  )
    return;
  const writesValue = targets.has('rename');
  const writesGroup = targets.has('renameGroup');
  if (!writesValue && !writesGroup) return { presentation: result };
  // An absent branch must not silently record an old caption/group.
  // Keep EXIT and self-referential titles out of recording programs.
  if (readsSelf || readsArtwork || targets.has('exit')) return;
  if ((writesValue && !writes.rename) || (writesGroup && !writes.renameGroup))
    return {
      stateDependent: true,
      inactiveState: { writesValue, writesGroup },
      rename: '',
      presentation: {
        layer: result.layer,
        opacity: result.opacity,
        color: result.color,
      },
    };
  return { stateDependent: true, ...writes, presentation: result };
}
