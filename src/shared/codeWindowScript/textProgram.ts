import { matchesStatePaths, readStateGroup } from './stateGroups';
import type { TextReader, TextReference } from './buttonText';
import { isReservedVariable, readStateDeclaration, readStateTerm, type StateReference } from './stateReferences';
import { isNativeRgba, type NativeRgba } from '../../types/settings/nativeAppearance';

/** A pure, deliberately limited text-language core. It has no UI, scheduler,
 * timeline, filesystem or JavaScript execution capability. */
type Atom =
  | { kind: 'literal'; value: string }
  | { kind: 'variable'; name: string }
  | { kind: 'this-button' }
  | { kind: TextReference; id: string };

type Condition = {
  terms: (StateReference & { recording: boolean })[];
  operator?: 'and' | 'or';
  /** Present only for a validated pair of mutually exclusive writes. */
  branch?: boolean;
  scopedLocal?: true;
  paths?: number[][];
};

export function opaquePaletteColor(fill: unknown): string | undefined {
  if (!isNativeRgba(fill) || fill.a !== 1) return;
  const rgb = [fill.r, fill.g, fill.b].map((channel) =>
    Math.round(channel * 255),
  );
  return 'rgb(' + rgb.join(', ') + ')';
}

type ColorOperand = { literal: string } | { id: string };

type Statement = {
  when?: Condition;
  line: number;
  value: Atom[];
} & (
  | { kind: 'assign'; name: string }
  | { kind: 'opacity'; yes: number; no: number }
  | { kind: 'color'; yes: ColorOperand; no?: ColorOperand }
  | { kind: 'rename'; pairedColor?: { fill: ColorOperand; line: number } }
  | { kind: 'renameGroup' | 'show' }
);

export type ScriptResult<T> =
  | { ok: true; value: T }
  | {
      ok: false;
      issue: {
        line: number;
        identifier?: string;
        code:
          | 'limit'
          | 'syntax'
          | 'unsupported'
          | 'missing-name'
          | 'ambiguous-name'
          | 'unavailable-name'
          | 'missing-id'
          | 'ambiguous-id'
          | 'undefined-variable';
      };
    };

type Token =
  | { kind: 'string' | 'word' | 'variable'; text: string }
  | { kind: '#' | '@' | '+' | '=' | ',' };

const MAX_SOURCE = 16_384;
const MAX_LINES = 128;
const MAX_TERMS = 32;
const MAX_VALUE = 4_096;

const failure = (
  line: number,
  code: Extract<ScriptResult<never>, { ok: false }>['issue']['code'],
  identifier?: string,
): ScriptResult<never> => ({
  ok: false,
  issue: identifier === undefined ? { line, code } : { line, code, identifier },
});

export const tokenize = (text: string, line: number): ScriptResult<Token[]> => {
  const tokens: Token[] = [];
  // Unknown words remain tokens so trailing unsupported syntax cannot be ignored.
  const lexer =
    /\s+|"([^"\r\n]*)"|'([^'\r\n]*)'|\$([A-Za-z0-9_]+)|([A-Za-z_]+)|([#@=+,])/gy;
  let from = 0;
  while (from < text.length) {
    const match = lexer.exec(text);
    if (!match) return failure(line, 'unsupported');
    from = lexer.lastIndex;
    const [, double, single, variable, word, punctuation] = match;
    if (double !== undefined || single !== undefined)
      tokens.push({ kind: 'string', text: double ?? single });
    else if (variable !== undefined)
      tokens.push({ kind: 'variable', text: variable });
    else if (word !== undefined)
      tokens.push({ kind: 'word', text: word.toLowerCase() });
    else if (punctuation === '#' || punctuation === '@' || punctuation === '=' || punctuation === '+' || punctuation === ',')
      tokens.push({ kind: punctuation });
    if (tokens.length > MAX_TERMS * 4 + 2) return failure(line, 'limit');
  }
  return { ok: true, value: tokens };
};

export const parseCommand = (
  tokens: Token[],
  line: number,
  conditional: boolean,
): ScriptResult<Statement> => {
  const [head, ...rest] = tokens;
  if (!head) return failure(line, 'syntax');
  const { kind } = head;
  const name = 'text' in head ? head.text : undefined;
  const assignment = kind === 'variable' ? head.text : undefined;
  if (
    assignment === undefined &&
    !(kind === 'word' && (name === 'rename' || name === 'show'))
  )
    return failure(line, 'unsupported');
  let cursor = 0;
  const command = rest[0];
  const renameGroup =
    kind === 'word' && name === 'rename' && command?.kind === 'word' && command.text === 'group';
  if (renameGroup) cursor++;
  if (assignment !== undefined && isReservedVariable(assignment))
    return failure(line, 'unsupported');
  if (assignment !== undefined && rest[cursor++]?.kind !== '=')
    return failure(line, 'syntax');
  const value: Atom[] = [];
  while (true) {
    if (value.length >= MAX_TERMS) return failure(line, 'limit');
    const token = rest[cursor++];
    if (!token) return failure(line, 'syntax');
    if (token.kind === 'string')
      value.push({ kind: 'literal', value: token.text });
    else if (token.kind === 'variable')
      value.push(
        token.text.toUpperCase() === 'THIS_BUTTON'
          ? { kind: 'this-button' }
          : { kind: 'variable', name: token.text },
      );
    else if (token.kind === 'word' && token.text === 'code') {
      const modifier = rest[cursor];
      const identity = modifier?.kind === 'word' && modifier.text === 'id';
      if (identity) cursor++;
      const target = rest[cursor++];
      if (target?.kind !== 'string' || !target.text) return failure(line, 'syntax');
      value.push({ kind: identity ? 'code-id' : 'code-output', id: target.text });
    } else {
      const full = token.kind === 'word' && token.text === 'button';
      if (token.kind !== '#' && token.kind !== '@' && !full)
        return failure(line, 'unsupported');
      const output = token.kind === '@' || (full && rest[cursor]?.kind === 'string');
      if (full && !output) {
        const nameToken = rest[cursor++];
        if (nameToken?.kind !== 'word' || nameToken.text !== 'name')
          return failure(line, 'unsupported');
        // Archived code windows also use BUTTON NAME #"id".
        if (rest[cursor]?.kind === '#') cursor++;
      }
      const id = rest[cursor++];
      if (id?.kind !== 'string' || !id.text) return failure(line, 'syntax');
      value.push({ kind: output ? 'button-output' : 'button-name', id: id.text });
    }
    if (cursor === rest.length) break;
    if (rest[cursor++]?.kind !== '+') return failure(line, 'unsupported');
  }
  if (conditional && name === 'show') return failure(line, 'unsupported');
  if (assignment !== undefined)
    return { ok: true, value: { kind: 'assign', line, value, name: assignment } };
  if (name !== 'rename' && name !== 'show') return failure(line, 'unsupported');
  return { ok: true, value: { kind: renameGroup ? 'renameGroup' : name, line, value } };
};

// Validate both branches before evaluating either. Only immutable text
// operands are allowed here, never an output or another conditional slot.
function textChoice(yes: Statement, no: Statement, read: (name:string)=>string|undefined) {
  if (yes.kind !== 'assign' || no.kind !== 'assign' || yes.name !== no.name) return;
  function render(atoms:Atom[]) {
    let value='';
    for (const atom of atoms) {
      const piece = atom.kind === 'literal' ? atom.value :
        atom.kind === 'variable' ? read(atom.name) : undefined;
      if (piece === undefined || value.length + piece.length > MAX_VALUE) return;
      value+=piece;
    }
    return value.trim() ? value : undefined;
  }
  const left=render(yes.value), right=render(no.value);
  if (left && right) return {variable:yes.name,yes:left,no:right};
}

// Read exactly one percentage tuple or ID, leaving any IF separator for
// the caller. Never interpolate script tokens or accept a CSS expression.
export const colorOperand = (source: string): { fill: ColorOperand; rest: string } | undefined => {
  const ref = /^\s*button\s+color\s+#(?:"([A-Za-z0-9]+)"|'([A-Za-z0-9]+)')\s*/i.exec(source);
  if (ref) return { fill: { id: ref[1] ?? ref[2] }, rest: source.slice(ref[0].length) };
  const match =
    /^\s*button\s+color\s*\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)\s*/i.exec(source);
  if (!match) return;
  const channels = match.slice(1).map(Number);
  if (channels.some(value => value > 100)) return;
  const rgb = channels.map(value => Math.round(value * 255 / 100));
  return { fill: { literal: 'rgb(' + rgb.join(', ') + ')' }, rest: source.slice(match[0].length) };
};

// Expressions are already reduced to immutable STATE reads. Require the
// exact same guard for every write, including the negative conditions.
const sameGuard = (a: Condition, b: Condition) =>
  !a.paths && !b.paths && a.branch === undefined && b.branch === undefined &&
  a.operator === b.operator && a.terms.length === b.terms.length &&
  a.terms.every(({ by, key, recording }, i) =>
    by === b.terms[i].by && key === b.terms[i].key && recording === b.terms[i].recording);

// Paired label writes may exclude other Codes, but must name exactly one
// active source. Code activation itself retains the one-ID latch contract.
function pairedSource(when: Condition) {
  if (when.paths || when.branch !== undefined || when.operator === 'or') return;
  const seen = new Set<string>();
  let source: string | undefined;
  for (const { by, key, recording } of when.terms) {
    if (by !== 'id' || !/^[A-Za-z0-9_]+$/.test(key) || seen.has(key)) return;
    seen.add(key);
    if (recording) {
      if (source !== undefined) return;
      source = key;
    }
  }
  return source;
}

// One guarded block per Code. Each block writes the same set of fields,
// with no implicit fallthrough between different recording conditions.
const validatePairs = (program: Statement[], forCode: boolean): ScriptResult<readonly Statement[]> => {
  const variables = new Map<string, string>();
  const codes = new Set<string>();
  let groupFor: Condition | undefined;
  let grouped: boolean | undefined;
  let palette: boolean | undefined;
  for (const s of program) {
    const [first, middle, last] = s.value;
    // A title can concatenate one saved name with a prefix, suffix,
    // or both. Do not admit a second reference or a computed operand.
    const ref = s.value.length === 3 && first.kind === 'literal' && last.kind === 'literal'
      ? middle
      : s.value.length === 2
        ? first.kind === 'literal' ? middle : middle.kind === 'literal' ? first : undefined
        : undefined;
    if (s.kind === 'assign' && !s.when && !codes.size && !groupFor &&
        ref?.kind === 'button-name' &&
        !variables.has(s.name)) {
      variables.set(s.name, ref.id);
      continue;
    }
    if (!s.when || s.value.length !== 1) return failure(s.line, 'unsupported');
    const source = pairedSource(s.when);
    if (!source || codes.has(source)) return failure(s.line, 'unsupported');
    // RENAME GROUP is a separate write to the same native label. Never
    // combine a group from one Code with a name or fill from another.
    if (s.kind === 'renameGroup') {
      if (groupFor || first.kind !== 'literal' || !first.value.trim())
        return failure(s.line, 'unsupported');
      groupFor = s.when;
      continue;
    }
    if (s.kind !== 'rename' || !s.pairedColor ||
        (groupFor && !sameGuard(groupFor, s.when)) ||
        first.kind !== 'variable' || !variables.has(first.name) ||
        (!forCode && variables.get(first.name) !== source))
      return failure(s.line, 'unsupported');
    grouped ??= groupFor !== undefined;
    palette ??= 'id' in s.pairedColor.fill;
    if (grouped !== (groupFor !== undefined) || palette !== ('id' in s.pairedColor.fill))
      return failure(s.line, 'unsupported');
    groupFor = undefined;
    variables.delete(first.name);
    codes.add(source);
  }
  if (groupFor || variables.size) return failure(1, 'unsupported');
  return { ok: true, value: program };
};

export const compileCodeWindowTextProgram = (
  source: string,
  allowState: boolean | 'native' = false,
  forCode = false,
  localSwitches?: ReadonlySet<string>,
  nativeLabelChoice = false,
  allowStateNot = false,
): ScriptResult<readonly Statement[]> => {
  const localNot = allowStateNot && allowState === true && !forCode;
  if (source.length > MAX_SOURCE) return failure(1, 'limit');
  const lines = source.split(/\r\n|\n|\r/);
  if (lines.length > MAX_LINES) return failure(MAX_LINES + 1, 'limit');
  const statements: Statement[] = [];
  const selections = new Map<string, number>();
  const aliases = new Map<string, StateReference>();
  const declared = new Set<string>();
  const unused = new Map<string, number>();
  const visuals = new Set<'opacity' | 'color'>();
  for (const [index, text] of lines.entries()) {
    const line = index + 1;
    if (text.trimStart().startsWith('//')) continue;
    // Only a leading block of immutable STATE reads is supported.
    // Do not enable a script on the strength of an unused declaration.
    const binding = (allowState === 'native' || localNot) && readStateDeclaration(text);
    if (binding) {
      const { variable, reference } = binding;
      const canonical = variable.toUpperCase();
      if (statements.length || declared.has(canonical) || isReservedVariable(canonical))
        return failure(line, 'unsupported');
      if (aliases.size >= MAX_TERMS) return failure(line, 'limit');
      aliases.set(variable, reference);
      declared.add(canonical);
      unused.set(variable, line);
      continue;
    }
    // A single, bounded condition prefix. The body still goes through the
    // ordinary text grammar; no nesting, arithmetic or host evaluation.
    let body = text;
    let when: Condition | undefined;
    if (allowState && /^\s*if\s*\(/i.test(text)) {
      when = { terms: [] };
      let negated = false;
      let requiresNot = false;
      body = text.trim().replace(/^if\s*\(/i, '');
      if (!body.endsWith(')')) return failure(line, 'unsupported');
      body = body.slice(0, -1);
      // Only validated label contexts support explicitly grouped guards.
      // Preserve the narrower one-source latch for native Code titles.
      const grouped = !forCode && (localNot || allowState === 'native') &&
        /(?:^|\b(?:and|or)\b)\s*\(/i.test(body) &&
        readStateGroup(body, aliases, true, undefined, true);
      if (grouped && grouped.grouped) {
        if (localNot && grouped.terms.some(t=>t.by !== 'id')) return failure(line,'unsupported');
        for (const variable of grouped.variables) unused.delete(variable);
        when = {terms:grouped.terms, paths:grouped.yes, ...(localNot && {scopedLocal:true as const})};
        body = grouped.rest;
      } else while (true) {
        const parsed = readStateTerm(body, aliases, undefined, localNot || allowState === 'native');
        if (!parsed) return failure(line, 'unsupported');
        if (when.terms.length >= MAX_TERMS) return failure(line, 'limit');
        const { term, operator, variable } = parsed;
        if (allowState !== 'native') {
          if (term.by !== 'id') return failure(line, 'unsupported');
          negated ||= parsed.negated;
          requiresNot ||= !!variable || !term.recording || operator === 'and';
        }
        if (variable) unused.delete(variable);
        when.terms.push(term);
        body = parsed.rest;
        if (operator === ',') break;
        if (when.operator && operator !== when.operator) return failure(line, 'unsupported');
        when.operator = operator === 'and' ? 'and' : 'or';
      }
      if (requiresNot && !localNot) return failure(line, 'unsupported');
      if (localNot && (negated || requiresNot)) {
        when.scopedLocal = true;
        if (new Set(when.terms.map(t => t.key)).size !== when.terms.length)
          return failure(line, 'unsupported');
      }
    }
    // Native labels only. Keep percentages out of the text grammar and
    // reject zero opacity until invisible-button hit testing is documented.
    if (!text.trim()) continue;
    if (allowState === 'native' && statements.length === visuals.size && visuals.size < 2) {
      const opacity =
        /^\s*button\s+opacity\s+([1-9]\d?|100)\s*,\s*button\s+opacity\s+([1-9]\d?|100)\s*$/i.exec(body);
      const color = colorOperand(body);
      if (opacity || color) {
        if (when) {
          const ids = new Set(when.terms.map(term => term.by + ':' + term.key));
          if (ids.size !== when.terms.length)
            return failure(line, 'unsupported');
        }
        if (color) {
          if (visuals.has('color')) return failure(line, 'unsupported');
          const other = color.rest.startsWith(',') ? colorOperand(color.rest.slice(1)) : undefined;
          if (when ? other?.rest !== '' : color.rest !== '')
            return failure(line, 'unsupported');
          statements.push({ kind: 'color', line, when, value: [], yes: color.fill, no: other?.fill });
          visuals.add('color');
        } else if (opacity) {
          if (!when || visuals.has('opacity')) return failure(line, 'unsupported');
          statements.push({
            kind: 'opacity', line, when, value: [],
            yes: Number(opacity[1]) / 100, no: Number(opacity[2]) / 100,
          });
          visuals.add('opacity');
        }
        continue;
      }
    }
    if (allowState === 'native' && when) {
      // A Code may list both names first and then both palette writes.
      // Match a preceding RENAME by its complete guard. validatePairs
      // still rejects unmatched, competing and non-title commands.
      const color = colorOperand(body);
      const previous = forCode && color && !color.rest
        ? statements.find(row => row.kind === 'rename' && row.when &&
            !row.pairedColor && sameGuard(row.when, when!))
        : statements[statements.length - 1];
      if (color && !color.rest &&
          previous?.kind === 'rename' && !previous.pairedColor &&
          previous.when && sameGuard(previous.when, when)) {
        previous.pairedColor = { fill: color.fill, line };
        continue;
      }
    }
    const lexed = tokenize(body, line);
    if (!lexed.ok) return lexed;
    if (!when && !lexed.value.length) continue;
    if (lexed.value.some(t => t.kind === 'variable' && declared.has(t.text.toUpperCase())))
      return failure(line, 'unsupported');
    // Quoted commas are string content. Only a punctuation token can
    // separate two statements, and both must write the same label field.
    const split = lexed.value.findIndex((token) => token.kind === ',');
    if (split < 0) {
      const command = parseCommand(lexed.value, line, !!when);
      if (!command.ok) return command;
      if (when) command.value.when = when;
      statements.push(command.value);
      continue;
    }
    const switchBranch = when?.terms.length === 1 && when.terms[0].by === 'id' &&
      localSwitches?.has(when.terms[0].key);
    if (!when || (allowState !== 'native' && !switchBranch && !localNot)) return failure(line, 'unsupported');
    // Both branches must bind to the same explicit local input set, even
    // when no term is negated. Do not widen the unscoped legacy grammar.
    if (localNot && !switchBranch) {
      if (new Set(when.terms.map(t => t.key)).size !== when.terms.length)
        return failure(line, 'unsupported');
      when.scopedLocal = true;
    }
    const yes = parseCommand(lexed.value.slice(0, split), line, true);
    if (!yes.ok) return yes;
    const no = parseCommand(lexed.value.slice(split + 1), line, true);
    if (!no.ok) return no;
    const choice = nativeLabelChoice && allowState === 'native' && !forCode &&
      textChoice(yes.value, no.value, name => {
        const definitions = statements.filter(s => s.kind === 'assign' &&
          s.name.toUpperCase() === name.toUpperCase());
        const def = definitions[0];
        if (definitions.length !== 1 || def.kind !== 'assign' || def.when ||
            def.name !== name || def.value.some(a=>a.kind!=='literal')) return;
        return def.value.map(a=>a.kind==='literal'?a.value:'').join('');
      });
    if (choice) {
      const writers = statements.filter(s => s.kind === 'assign' &&
        s.name.toUpperCase() === choice.variable.toUpperCase());
      const initial = writers[0];
      if (writers.length !== 1 || initial.kind !== 'assign' || initial.when ||
          initial.name !== choice.variable || initial.value.length !== 1 ||
          initial.value[0].kind !== 'literal' || initial.value[0].value !== '')
        return failure(line, 'unsupported');
      selections.set(choice.variable, line);
    }
    if (!choice && (
      (yes.value.kind !== 'rename' && yes.value.kind !== 'renameGroup') ||
      yes.value.kind !== no.value.kind
    ))
      return failure(line, 'unsupported');
    statements.push(
      { ...yes.value, when: { ...when, branch: true } },
      { ...no.value, when: { ...when, branch: false } },
    );
  }
  for (const [name, line] of selections) {
    if (!statements.some(s => s.line > line && !s.when &&
        (s.kind === 'rename' || s.kind === 'renameGroup') &&
        s.value.some(atom => atom.kind === 'variable' && atom.name === name)) ||
        statements.some(s => s.line > line && s.kind === 'assign' &&
          s.name.toUpperCase() === name.toUpperCase())) return failure(line, 'unsupported');
  }
  for (const line of unused.values()) return failure(line, 'unsupported');
  if (statements.some(s => s.kind === 'rename' && s.pairedColor))
    return validatePairs(statements, forCode);
  // The visual guard is not a text assignment. A mixed program must
  // still have its own recording condition and a destination for the label.
  if (statements.length > 1 && statements.some(s => s.kind === 'color' && !s.when))
    return failure(1, 'unsupported');
  if (visuals.size && statements.length > visuals.size) {
    const text = statements.slice(visuals.size);
    if (!text.some(s => s.when) ||
        !text.some(s => s.kind === 'rename' || s.kind === 'renameGroup'))
      return failure(text[0].line, 'unsupported');
  }
  return { ok: true, value: statements };
};

/** Native Codes may use only the validated same-ID condition pairs.
 * Never turn a label-only command or a lone IF into a recording action. */
export function compileNativeCodeTitle(source: string) {
  const plain = compileCodeWindowTextProgram(source);
  if (plain.ok) return plain;
  const paired = compileCodeWindowTextProgram(source, 'native', true);
  if (!paired.ok) return paired;
  if (!paired.value.some(s => s.kind === 'rename' && s.pairedColor) ||
      paired.value.some(s => s.kind === 'renameGroup')) return plain;
  return paired;
}

export interface ScriptButtonName {
  /** Verified immutable native name. A name alone grants neither STATE nor color. */
  storedName?: true;
  paletteFill?: NativeRgba;
  recording?: boolean;
  /** Verified renamed Code. Only the stable ID can observe this transition. */
  idRecording?: boolean;
  /** Only ID reads in local programs may observe an authored start. */
  linkedRecording?: boolean;
  native?: boolean;
  identifier?: string;
  name: string;
}

export interface ScriptTextEffects {
  presentation?: import('./buttonPresentation').ButtonPresentation;
  activationRules?: import('./activationLabel').ActivationRules;
  /** A complete native Code duration display. No recording or naming effects. */
  durationMetric?: import('./reportMetric').ReportMetric;
  instanceCount?: import('./instanceCount').InstanceCount;
  /** Canvas only, never changes label targeting or the stored appearance. */
  opacity?: number;
  color?: string;
  stateDependent?: true;
  /** Complete SHOW BUTTON STATE command on a validated native label. */
  displayState?: true;
  /** Reference selected on Code activation. Not part of the document. */
  codeGuard?: string;
  /** No guard matched after validating the entire program. Never a name. */
  inactiveState?: { writesValue: boolean; writesGroup: boolean };
  rename?: string;
  renameGroup?: string;
  show?: string;
}

export const evaluateCodeWindowTextProgram = (
  program: readonly Statement[],
  currentWindow: readonly ScriptButtonName[],
  thisButtonName?: string,
  native = false,
  nativeCode?: { activeGuard?: string },
  readText?: TextReader,
): ScriptResult<ScriptTextEffects> => {
  const readsOutput = program.some(s => s.value.some(atom => 'id' in atom && atom.kind !== 'button-name'));
  const palette = new Map<string, NativeRgba>();
  const states = new Map<string, boolean>();
  const storedNames = new Set<string>();
  const names = new Map<string, string | null>();
  const byName = new Map<string, ScriptButtonName | null>();
  const readsNames = program.some(s => s.when?.terms.some(term => term.by === 'name'));
  for (const button of currentWindow) {
    if (readsNames) byName.set(button.name, byName.has(button.name) ? null : button);
    if (!button.identifier) continue;
    if (native && button.native && button.storedName)
      storedNames.add(button.identifier);
    if (native && button.native && button.paletteFill)
      palette.set(button.identifier, button.paletteFill);
    const state = button.recording ?? (native ? button.idRecording : button.linkedRecording);
    if (Boolean(button.native) === native && typeof state === 'boolean')
      // Keep the activation branch visible until a manual or timed Code ends.
      // This projection has no effect on the live state seen by labels.
      states.set(button.identifier, nativeCode?.activeGuard === undefined
        ? state : button.identifier === nativeCode.activeGuard);
    names.set(
      button.identifier,
      names.has(button.identifier) ? null : button.name,
    );
  }
  // Both arms must be known at open, even when only one is displayed.
  // No recursion or lookup by title, rendered style or local button ID.
  const readColor = (operand: ColorOperand, line: number): ScriptResult<string> => {
    if ('literal' in operand) return { ok: true, value: operand.literal };
    const { id } = operand;
    if (!names.has(id)) return failure(line, 'missing-id', id);
    if (names.get(id) === null) return failure(line, 'ambiguous-id', id);
    const value = opaquePaletteColor(palette.get(id));
    return value ? { ok: true, value } : failure(line, 'unsupported', id);
  };
  const variables = new Map<string, string>();
  const effects: ScriptTextEffects = {};
  // An independent name operand must itself be a safe, static native
  // reference. Validate even the unselected branch, before emitting effects.
  const guardedCode = nativeCode && program.some(s => s.kind === 'rename' && s.pairedColor);
  const initializedEmpty = new Set<string>();
  const conditionalWrites = new Set<string>();
  let stateProgram = false;
  for (const statement of program) {
    let enabled = !statement.when;
    if (statement.when) {
      if (native && statement.when.scopedLocal) return failure(statement.line, 'unsupported');
      if (statement.kind !== 'opacity' && statement.kind !== 'color') stateProgram = true;
      // Check every operand, including a logically short-circuited one.
      // An unknown or ineligible code is never equivalent to STATE = 0.
      const { terms, operator, branch } = statement.when;
      const matches: boolean[] = [];
      for (const { key: id, by, recording } of terms) {
        if (by === 'name') {
          const button = byName.get(id);
          if (button === undefined) return failure(statement.line, 'missing-name');
          if (button === null) return failure(statement.line, 'ambiguous-name');
          // Only validated, unlinked, fixed-name native Code buttons supply
          // this boolean. A missing state is not a stopped recording.
          if (!native || !button.native || typeof button.recording !== 'boolean')
            return failure(statement.line, 'unavailable-name');
          matches.push(button.recording === recording);
          continue;
        }
        if (!names.has(id)) return failure(statement.line, 'missing-id', id);
        if (names.get(id) === null)
          return failure(statement.line, 'ambiguous-id', id);
        if (!states.has(id)) return failure(statement.line, 'unsupported', id);
        matches.push(states.get(id) === recording);
      }
      const match = statement.when.paths ? matchesStatePaths(statement.when.paths,matches)
        : operator === 'and' ? matches.every(Boolean) : matches.some(Boolean);
      enabled = match === (branch ?? true);
      if (statement.kind === 'assign' && !initializedEmpty.has(statement.name))
        return failure(statement.line, 'unsupported');
    }
    if (statement.kind === 'color') {
      if (!native || effects.color !== undefined || (statement.when && !statement.no))
        return failure(statement.line, 'unsupported');
      const yes = readColor(statement.yes, statement.line);
      if (!yes.ok) return yes;
      const no = statement.no ? readColor(statement.no, statement.line) : yes;
      if (!no.ok) return no;
      effects.color = enabled ? yes.value : no.value;
      continue;
    }
    if (statement.kind === 'opacity') {
      if (!native || effects.opacity !== undefined || !statement.when)
        return failure(statement.line, 'unsupported');
      // Do not add a conditional write: opacity must never authorize a
      // dormant label. A later failure discards the entire projection.
      effects.opacity = enabled ? statement.yes : statement.no;
      continue;
    }
    let value = '';
    for (const atom of statement.value) {
      if (atom.kind === 'literal') value += atom.value;
      else if (atom.kind === 'this-button') {
        if (thisButtonName === undefined)
          return failure(statement.line, 'undefined-variable');
        value += thisButtonName;
      } else if (atom.kind === 'variable') {
        const variable = variables.get(atom.name);
        if (variable === undefined)
          return failure(statement.line, 'undefined-variable');
        value += variable;
      } else if (readsOutput) {
        // An output has a different namespace from a stored name. Do not
        // weaken the conditional Code title latch or mix snapshots.
        if (!readText || guardedCode) return failure(statement.line, 'unsupported');
        const result = readText(atom.kind, atom.id, statement.line);
        if (!result.ok) return result;
        value += result.value;
      } else {
        const name = names.get(atom.id);
        if (name === undefined)
          return failure(statement.line, 'missing-id', atom.id);
        if (name === null)
          return failure(statement.line, 'ambiguous-id', atom.id);
        if (guardedCode && (!name.trim() || (!states.has(atom.id) && !palette.has(atom.id) && !storedNames.has(atom.id))))
          return failure(statement.line, 'unsupported', atom.id);
        value += name;
      }
      if (value.length > MAX_VALUE) return failure(statement.line, 'limit');
    }
    if (statement.when?.branch !== undefined && !value.trim())
      return failure(statement.line, 'unsupported');
    if (statement.kind === 'rename' && statement.pairedColor) {
      if (!native || !value.trim()) return failure(statement.line, 'unsupported');
      const color = readColor(statement.pairedColor.fill, statement.pairedColor.line);
      if (!color.ok) return color;
      if (enabled) {
        effects.color = color.value;
        // A negative term may precede the sole positive term. Pin the
        // latter so the running interval cannot change rows on a new press.
        if (nativeCode) effects.codeGuard = statement.when?.terms.find(t => t.recording)?.key;
      }
    }
    if (!enabled) continue;
    const destination =
      statement.kind === 'assign' ? '$' + statement.name : statement.kind;
    if (conditionalWrites.has(destination))
      return failure(statement.line, 'unsupported');
    if (statement.when) {
      if (statement.kind !== 'assign' && effects[statement.kind] !== undefined)
        return failure(statement.line, 'unsupported');
      conditionalWrites.add(destination);
    }
    if (statement.kind === 'assign') {
      if (!statement.when) {
        if (value === '') initializedEmpty.add(statement.name);
        else initializedEmpty.delete(statement.name);
      }
      variables.set(statement.name, value);
    } else effects[statement.kind] = value;
  }
  if (stateProgram) {
    effects.stateDependent = true;
    const writesValue = program.some((s) => s.kind === 'rename');
    const writesGroup = program.some((s) => s.kind === 'renameGroup');
    if (!writesValue && !writesGroup) return failure(1, 'unsupported');
    // Distinguish a closed guard from an active write of an empty value.
    // Keep the inert sentinel below for existing consumers of rename.
    const blankLiteral = program.some(
      (s) =>
        (s.kind === 'rename' || s.kind === 'renameGroup') &&
        s.value.every((atom) => atom.kind === 'literal' && !atom.value.trim()),
    );
    if (!conditionalWrites.size && !blankLiteral)
      effects.inactiveState = { writesValue, writesGroup };
    // Never use an authored fallback title/group when its guard is closed.
    if (
      !conditionalWrites.size ||
      (writesValue && effects.rename === undefined) ||
      (writesGroup && effects.renameGroup === undefined)
    )
      effects.rename = '';
  }
  return { ok: true, value: effects };
};
