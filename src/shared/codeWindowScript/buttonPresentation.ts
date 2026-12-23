import type { TextReader } from './buttonText';
import { opaquePaletteColor, type ScriptTextEffects } from './textProgram';
import type { WindowRead } from './outputPath';
import type { CodeWindowScriptInput as Input } from './resolveNames';
import { binding, linesOf } from './instanceCount';
import {
  exclusiveWrites,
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
  | { key: 'exit'; value: true }
  | { key: 'rename' | 'renameGroup' | 'output'; value: null };
// null = a known writer is idle. Missing, ambiguous and cyclic reads
// are undefined and invalidate even an unselected branch.
type Value = string | number | null;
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
    else if (c === '(' && ++depth > 5) return;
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
  palette: (key: string) => string | undefined,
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
    if (value === null)
      return { key: label[1] ? 'renameGroup' : 'rename', value };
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
    if (value === null) return { key: 'output', value };
    if (value !== undefined) return { key: 'output', value: String(value) };
    return;
  }
  const opacity = /^BUTTON[ \t]+OPACITY[ \t]+(\d{1,3})$/i.exec(text);
  if (opacity && Number(opacity[1]) <= 100)
    return { key: 'opacity', value: Number(opacity[1]) / 100 };
  const swatch = /^BUTTON\s+COLOR\s+#(["'])([A-Za-z0-9]+)\1$/i.exec(text);
  if (swatch) {
    const fill = palette(swatch[2]);
    return fill ? { key: 'color', value: fill } : undefined;
  }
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

/** Prove that the entire source can only paint a background. Never run
 * the target, project its color, or make it a provider of live state. */
export function onlyChangesBackground(source: string, palette: (id: string) => string | undefined) {
  if (source.length > 16_384 || source.split(/\r\n|\r|\n/).length > 128) return false;
  const text = source.trim();
  if (!/^BUTTON[ \t]+COLOR\b/i.test(text) || /[\r\n]/.test(text)) return false;
  return command(text, () => undefined, palette)?.key === 'color';
}

// The presentation and the label it identifies are compiled together.
// The returned fields are ephemeral. Neither output nor a displayed title
// becomes an anchor for recording programs.
export function readButtonEffects(
  self: Input,
  index: Index,
  textFor?: TextReader,
  verifiedState?: (
    target: Input,
    by: StateReference['by'],
  ) => boolean | undefined,
  liveOutput?: WindowRead,
): ScriptTextEffects | undefined {
  const paintOnly = self.paintOnly && !self.decorative;
  const scope = self.decorative || paintOnly ? 'native' : self.textScope;
  if (
    !scope ||
    !self.scriptSource ||
    (!self.decorative && !paintOnly && self.skipEvaluation) ||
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
  const empty = new Set<string>();
  let readsSelf = false;
  let readsArtwork = false;
  let liveRef: string | undefined;

  function palette(key: string) {
    const ref = index.id.get(key);
    if (
      !ref?.native ||
      scope !== 'native' ||
      ref === self ||
      ref.scriptSource !== undefined ||
      (!ref.storedData && (ref.skipEvaluation || ref.textScope !== 'native'))
    )
      return;

    return opaquePaletteColor(ref.storedData?.fill ?? ref.paletteFill);
  }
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
    if (scope === 'local' && by === 'id' && !b.native && !b.scriptSource &&
        typeof b.linkedRecording === 'boolean') return Number(b.linkedRecording);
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
      return valid(value) || (segment && /^ +$/.test(value))
        ? value
        : undefined;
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
      if (result?.ok) return result.value;
      if (
        !liveOutput ||
        reference[2] ||
        !self.native ||
        scope !== 'native' ||
        !self.stateLabel ||
        !self.nativeLabelValueAnchor ||
        self.decorative
      )
        return;
      const value = liveOutput(reference[1] ? 'output' : 'named-output', key);
      if (value === undefined || (value !== null && !valid(value))) return;
      const identifier = JSON.stringify([!!reference[1], key]);
      if (liveRef && liveRef !== identifier) return;
      liveRef = identifier;
      return value;
    }
    const name =
      /^(?:#|BUTTON[ \t]+NAME[ \t]+(?:#[ \t]*)?)(?:"([^"]+)"|'([^']+)')$/i.exec(
        s,
      );
    if (name) {
      const id = name[1] ?? name[2];
      if (paintOnly) {
        const result = textFor?.('button-name', id, 1);
        if (result?.ok) return result.value;
      }
      const target = stable(index.id.get(id));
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
      count = 0,
      idle = false;
    for (let i = 0; i <= s.length; i++) {
      const c = s[i];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '+' || i === s.length) {
        if (++count > 32) return;
        const value = atom(s.slice(start, i).trim(), true);
        if (value === null) idle = true;
        else if (typeof value !== 'string') return;
        else text += value;
        if (text.length > 4096) return;
        start = i + 1;
      }
    }
    if (quote) return;
    return idle ? null : valid(text) ? text : undefined;
  }
  // AND/OR may group a flat list. Reject mixed operators rather than
  // invent precedence. Resolve every operand, including false branches.
  function guard(s: string, requirements?: Map<Input, boolean>) {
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
      requirements?.set(ref, term.recording);
      if (variable) used.add('$' + variable);
      matches.push(value === Number(term.recording));
      if (parsed.operator === ',') {
        if (parsed.rest) return;
        if (operator === 'or') requirements?.clear();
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
    if (left == null || right == null || typeof left !== typeof right) return;
    if (cmp[2] === '=') return left === right;
    if (cmp[2] === '!=') return left !== right;
    if (typeof left === 'number' && typeof right === 'number')
      return cmp[2] === '<' ? left < right : left > right;
  }

  // Check both arms, not just the one currently painted. Nested branches
  // may only write the same field. We never choose between competing writes.
  type Branch = {
    key: Command['key'];
    action?: Command;
    required?: ReadonlyMap<Input, boolean>;
  };
  let hidden = false;
  function branch(
    line: string,
    depth = 0,
    stateOnly = true,
  ): Branch | undefined {
    const test = /^IF[ \t]*\((.+)\)$/i.exec(line);
    if (!test) {
      const action = command(line, read, palette);
      if (!action) return;
      const { key } = action;
      if (key === 'rename' || key === 'renameGroup') {
        if (
          !depth ||
          !stateOnly ||
          !self.stateLabel ||
          self.decorative ||
          (self.native && !self.nativeLabelValueAnchor)
        )
          return;
      }
      if (key === 'exit' && depth !== 1) return;
      if (key === 'opacity' && !action.value) hidden = true;
      return { key, action };
    }
    if (depth >= 4) return;
    const args = fields(test[1]);
    if (!args) return;
    const required = new Map<Input, boolean>();
    const guarded = guard(args[0], required);
    const enabled = guarded ?? comparison(args[0]);
    if (enabled === undefined) return;
    const statePath = stateOnly && guarded !== undefined;
    const yes = branch(args[1], depth + 1, statePath);
    const no = args[2] ? branch(args[2], depth + 1, statePath) : undefined;
    if (!yes || (args[2] && (no?.key !== yes.key || yes.key === 'exit')))
      return;
    const result: Branch = {
      key: yes.key,
      action: enabled ? yes.action : no?.action,
    };
    // A false arm writes the same field, so the outer guard is no
    // longer required. Only use unconditional facts of the outer IF.
    // Ordinary STCW used to allow only a complementary pair on one
    // input. Never use a complex local guard to admit another program.
    if (
      !no &&
      guarded !== undefined &&
      (scope === 'native' || required.size === 1)
    )
      result.required = required;
    return result;
  }

  const reserve = exclusiveWrites<Command['key'], Input>();
  let pairedOutput = false;
  const simpleOutputs = new Set<Command['key']>();
  let partitioned = false;
  let stopped = false;
  let pending = false;
  for (const line of lines) {
    const entry = binding(line);
    if (entry) {
      const canonical = entry.name.toUpperCase();
      if (targets.size || declared.has(canonical)) return;
      const alias = readStateDeclaration(line);
      const initialized = /^(?:""|'')$/.test(entry.value);
      if (initialized) empty.add(entry.name);
      const value = initialized
        ? null
        : alias
          ? state(alias.reference.by, alias.reference.key)
          : read(entry.value);
      if (value === undefined) return;
      if (alias) aliases.set(alias.variable, alias.reference);
      declared.add(canonical);
      vars.set(entry.name, value);
      continue;
    }
    // A blank temporary may be filled once before any reads. Independent
    // of branch order: repeated assignments and reads before binding fail.
    const temporary = /^IF[ \t]*\((.+)\)$/i.exec(line);
    const args = temporary && fields(temporary[1]);
    const assignment = args && binding(args[1]);
    if (args && assignment) {
      const condition = guard(args[0]);
      const { name } = assignment;
      if (
        condition === undefined ||
        targets.size ||
        !empty.has(name) ||
        used.has(name)
      )
        return;
      const alternative = args[2] && binding(args[2]);
      if (args[2] && (!alternative || alternative.name !== name)) return;
      const yes = read(assignment.value);
      const no = alternative ? read(alternative.value) : null;
      if (
        used.has(name) ||
        yes === undefined ||
        no === undefined ||
        typeof yes === 'number' ||
        typeof no === 'number'
      )
        return;
      empty.delete(name);
      vars.set(name, condition ? yes : no);
      continue;
    }
    const parsed = branch(line);
    if (!parsed) return;
    const { key, action } = parsed;
    if (targets.has(key)) {
      if (
        key === 'exit' ||
        (scope !== 'native' && key !== 'output' && key !== 'outputColor')
      )
        return;
      const output = key === 'output' || key === 'outputColor';
      if (output) pairedOutput = true;
      if (!output || !simpleOutputs.has(key) || parsed.required?.size !== 1)
        partitioned = true;
    } else if (parsed.required?.size === 1) simpleOutputs.add(key);
    if (!reserve(key, parsed.required)) return;
    // A leading EXIT can suppress a label. Never rely on ordering
    // relative to an earlier write of the name or its group.
    if (key === 'exit' && (targets.has('rename') || targets.has('renameGroup')))
      return;
    if (key === 'exit' && line === lines[lines.length - 1]) return;
    targets.add(key);
    // Validate unreachable rows too. EXIT cannot conceal an unsupported
    // command or authorize a partial program.
    if (!action || stopped) continue;
    if (action.value === null) pending = true;
    else if (action.key === 'exit') stopped = true;
    else if (action.key === 'rename' || action.key === 'renameGroup')
      writes[action.key] = action.value;
    else Object.assign(result, { [action.key]: action.value });
  }
  // A display-only receiver may show a value with independent foreground
  // and background. Never salvage the SHOW from a command with side effects.
  const displayOutput = self.paintOnly && targets.has('output') &&
    [...targets].every(key => key === 'output' || key === 'outputColor' || key === 'color');
  if (
    (paintOnly && !displayOutput) ||
    (displayOutput && result.output === undefined) ||
    empty.size ||
    used.size !== vars.size ||
    (hidden && !self.decorative) ||
    (targets.has('outputColor') && !targets.has('output')) ||
    // Leave pre-existing STATE/opacity and SHOW programs with their own
    // strict readers. A failed bind there must not grant a recording route.
    (!displayOutput && !readIdentifier &&
      !pairedOutput &&
      !targets.has('layer') &&
      !targets.has('titleColor') &&
      !targets.has('exit'))
  )
    return;
  const writesValue = targets.has('rename');
  const writesGroup = targets.has('renameGroup');
  if (!writesValue && !writesGroup)
    return liveRef || pending ? undefined : { presentation: result };
  // An absent branch must not silently record an old caption/group.
  // No self-referential titles or new legacy recording programs.
  if (readsSelf || readsArtwork || (targets.has('exit') && scope !== 'native'))
    return;
  if (
    pending ||
    // For a newly supported partition, require the displayed value
    // as well as both label fields. Preserve the old single-pair path.
    ((partitioned || targets.has('exit')) &&
      targets.has('output') &&
      result.output === undefined) ||
    (writesValue && !writes.rename) ||
    (writesGroup && !writes.renameGroup)
  )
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
