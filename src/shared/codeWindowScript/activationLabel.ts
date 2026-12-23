import type { TextReader } from './buttonText';
import { exclusiveWrites, isReservedVariable, readStateDeclaration, readStateTerm, type StateReference } from './stateReferences';
import { compileCodeWindowTextProgram, readTextChoice, type ScriptResult } from './textProgram';
import type { ButtonPresentation } from './buttonPresentation';

export interface ActivationLabel {
  readonly group: string;
  readonly name: string;
  readonly trackingId: string;
}

type StateCheck = StateReference & { recording: boolean };

interface Requirement {
  buttonId: string;
  identifier: string;
  byName?: true;
  recording: boolean;
}

export type ActivationRule = {
  label: ActivationLabel;
  /** Already bound to distinct independent Codes in this document. */
  requires?: readonly Requirement[];
};
export type ActivationRules = readonly ActivationRule[];

const validText = (s: string): boolean =>
  !!s && s === s.trim() && s.length <= 4096 && !/[\\\x00-\x1f]/.test(s);

const invert = (term: StateCheck): StateCheck => ({ ...term, recording: !term.recording });

// Keep paths disjoint. An OR exits unless every term is false. For AND,
// the first false term selects exactly one continuation. No general boolean
// expansion, mixed precedence or evaluation of a dormant command.
function readPredicate(
  body: string, aliases: ReadonlyMap<string, StateReference>, used: Set<string>,
) {
  const terms: StateCheck[] = [];
  let operator: string | undefined;
  while (terms.length < 31) {
    const next = readStateTerm(body, aliases);
    if (!next) return;
    terms.push(next.term);
    if (next.variable) used.add(next.variable);
    if (next.operator === ',') {
      // Partition by the first decisive operand so every input snapshot
      // selects exactly one path, including when multiple OR terms hold.
      const any = operator === 'or';
      const decisive = terms.map((term,i)=>[
        ...terms.slice(0,i).map(t=>any ? invert(t) : t),
        any ? term : invert(term),
      ]);
      const other = [terms.map(t=>any ? invert(t) : t)];
      return {yes:any ? decisive : other, no:any ? other : decisive, rest:next.rest};
    }
    if (operator && operator !== next.operator) return;
    operator = next.operator;
    body = next.rest;
  }
}

// Exactly one positive self term authorizes an activation. Other terms
// describe a snapshot, never listeners on the referenced buttons.
function readGuard(
  text: string, identifier: string,
  aliases: ReadonlyMap<string, StateReference>, selfNames: ReadonlyMap<string, string>,
  used: Set<string>, selfName?: string,
) {
  const start = /^if\s*\(\s*/i.exec(text);
  if (!start) return;
  let rest = text.slice(start[0].length);
  let self = false;
  const peers: StateCheck[] = [];
  for (let i = 0; i < 32; i++) {
    const read = readStateTerm(rest, aliases, selfNames);
    if (!read || read.operator === 'or') return;
    const { term, variable } = read;
    if (variable) used.add(variable);
    if (term.key === (term.by === 'id' ? identifier : selfName)) {
      if (self || !term.recording) return;
      self = true;
    } else {
      if (term.by === 'id' && !/^[A-Za-z0-9_]+$/.test(term.key)) return;
      peers.push(term);
    }
    rest = read.rest;
    if (read.operator === ',') return self ? { peers, rest } : undefined;
  }
}

/** Compile a whole, bounded set of immutable label declarations and
 * guarded writes. No expression substitution or evaluation of other scripts. */
export function bindActivationLabels(
  source: string,
  identifier: string,
  controls: ReadonlyMap<string, string>,
  counts: ReadonlyMap<string, number>,
  readText?: TextReader,
  names?: {
    self?: string;
    controls: ReadonlyMap<string, string>;
    index: ReadonlyMap<string, unknown>;
    palette?: (id: string) => string | undefined;
  },
): (ScriptResult<ActivationRules> & { feedback?: ButtonPresentation }) | undefined {
  if (source.length > 16_384 || (identifier ? !/^[A-Za-z0-9_]+$/.test(identifier) : !names?.self) ||
      !/\badd\s+label\b/i.test(source)) return;
  const lines = source.split(/\r\n?|\n/);
  if (lines.length > 128) return;
  const constants = new Map<string, string>();
  const aliases = new Map<string, StateReference>();
  const selfNames = new Map<string, string>();
  const declared = new Set<string>();
  const used = new Set<string>();
  const rules: ActivationRule[] = [];
  let paths: StateCheck[][] = [[]];
  const choices = new Map<string, { name:string; condition:StateCheck[] }[]>();
  const reserve = exclusiveWrites<string, string>();
  const feedback: ButtonPresentation = {};
  for (const [index, raw] of lines.entries()) {
    const text = raw.trim();
    if (!text || text.startsWith('//')) continue;
    const binding = /^\$([a-z_][a-z0-9_]*)\s*=\s*(.+)$/i.exec(text);
    if (binding) {
      const [, variable] = binding;
      const canonical = variable.toUpperCase();
      if (paths[0].length || declared.size >= 32 || isReservedVariable(canonical) ||
          declared.has(canonical)) return;
      declared.add(canonical);
      if (/^\(\s*\$this_button\s*\)$/i.test(binding[2])) {
        if (!names?.self || !validText(names.self)) return;
        selfNames.set(variable, names.self);
        continue;
      }
      const state = readStateDeclaration(text);
      if (state) {
        aliases.set(variable, state.reference);
        continue;
      }
      // Use the same assignment grammar as SHOW and RENAME. Only resolve
      // earlier text declarations and this document's immutable inputs.
      // No substitution into a second program, even for quoted output.
      const parsed = compileCodeWindowTextProgram(text);
      if (!parsed.ok || parsed.value.length !== 1) return;
      const assignment = parsed.value[0];
      if (assignment.kind !== 'assign' || assignment.when || assignment.name !== variable) return;
      let value = '';
      for (const atom of assignment.value) {
        if (atom.kind === 'literal') value += atom.value;
        else if (atom.kind === 'this-button') {
          if (!names?.self || !validText(names.self)) return;
          value += names.self;
        } else if (atom.kind === 'variable' && atom.name.toUpperCase() === 'BUTTON_ID') {
          if (!names || !identifier) return;
          value += identifier;
        } else if (atom.kind === 'variable') {
          const input = constants.get(atom.name);
          if (input === undefined) return;
          used.add(atom.name);
          value += input;
        } else {
          if (!readText) return;
          const result = readText(atom.kind, atom.id, index + 1);
          if (!result.ok) return result;
          value += result.value;
        }
        if (value.length > 4096) return;
      }
      if (!validText(value)) return;
      constants.set(variable, value);
      continue;
    }
    const prefix = names && /^if\s*\(\s*/i.exec(text);
    if (prefix && /,\s*exit\s*\)$/i.test(text)) {
      if (rules.length || Object.keys(feedback).length) return;
      const predicate = readPredicate(text.slice(prefix[0].length), aliases, used);
      if (!predicate || !/^\s*exit\s*\)$/i.test(predicate.rest)) return;
      const next = predicate.no;
      if (paths.length * next.length > 32) return;
      paths = paths.flatMap(path => next.map(extra => [...path, ...extra]));
      if (paths.some(path => path.length >= 32)) return;
      continue;
    }
    const first = prefix && readPredicate(text.slice(prefix[0].length), aliases, used);
    if (first && /^\s*\$/.test(first.rest) && text.endsWith(')')) {
      if (paths[0].length || rules.length || Object.keys(feedback).length || declared.size >= 32) return;
      const choice = readTextChoice(first.rest.slice(0, -1).trim(), name => {
        used.add(name);
        return constants.get(name);
      });
      if (!choice || !validText(choice.yes) || !validText(choice.no)) return;
      const key = choice.variable.toUpperCase();
      if (declared.has(key) || isReservedVariable(key)) return;
      declared.add(key);
      choices.set(choice.variable, [
        ...first.yes.map(condition=>({name:choice.yes,condition})),
        ...first.no.map(condition=>({name:choice.no,condition})),
      ]);
      continue;
    }
    const guard = readGuard(text, identifier, aliases, selfNames, used, names?.self);
    if (!guard) return;
    // A single positive self guard can also paint the button. Display
    // never drives activation and cannot grant permission for a write.
    if (names && !guard.peers.length && !paths[0].length) {
      const color = /^\s*button\s+color\s+#(["'])([a-z0-9]+)\1\s*\)$/i.exec(guard.rest);
      if (color) {
        const value = names.palette?.(color[2]);
        if (!value || feedback.color !== undefined) return;
        feedback.color = value;
        continue;
      }
      const show = /^\s*show\s+\$([a-z_][a-z0-9_]*)\s*\)$/i.exec(guard.rest);
      if (show) {
        const value = constants.get(show[1]);
        if (!value || feedback.output !== undefined) return;
        used.add(show[1]);
        feedback.output = value;
        continue;
      }
    }
    if (rules.length >= 32) return;
    const write = /^add\s+label\s+(?:(?:"([^"]+)"|'([^']+)')\s*:\s*)?\$([a-z_][a-z0-9_]*)\s+with\s+id\s+(["'])([a-z0-9]+(?: [a-z0-9]+)*)\4\s*\)$/i
      .exec(guard.rest.trimStart());
    if (!write) return;
    const name = constants.get(write[3]);
    const choice = choices.get(write[3]);
    const group = write[1] ?? write[2] ?? '';
    if ((!choice && !name) || (group && !validText(group))) return;
    used.add(write[3]);
    const variants = choice ?? [{ name: name!, condition: [] }];
    if (rules.length + variants.length * paths.length > 32) return;
    for (const path of paths) for (const variant of variants) {
      const peers = [...path, ...guard.peers, ...variant.condition];
      if (peers.length >= 32) return;
      const label = { group, name: variant.name, trackingId: write[5] };
      const requires: Requirement[] = [];
      const seen = new Set<string>();
      for (const { by, key, recording } of peers) {
        if (key === (by === 'id' ? identifier : names?.self) ||
            (by === 'id' && !/^[A-Za-z0-9_]+$/.test(key))) return;
        const byName = by === 'name';
        const buttonId = byName ? names?.controls.get(key) : controls.get(key);
        const count = counts.get(key);
        if (!buttonId || (!byName && count !== 1)) {
          const code = byName
            ? !names?.index.has(key) ? 'missing-name' :
              names.index.get(key) === null ? 'ambiguous-name' : 'unavailable-name'
            : !count ? 'missing-id' : count > 1 ? 'ambiguous-id' : 'unsupported';
          return { ok: false, issue: { line: index + 1, identifier: key, code } };
        }
        // A saved name and an ID can resolve to the very same endpoint.
        if (seen.has(buttonId)) return;
        seen.add(buttonId);
        requires.push({ buttonId, identifier: key, recording, ...(byName ? { byName: true } : {}) });
      }
      // Mutually exclusive variants may share a per-instance tracking ID.
      // Two simultaneously eligible writes still invalidate the program.
      if (!reserve(label.trackingId, new Map(requires.map(r => [r.buttonId, r.recording])))) return;
      rules.push(requires.length ? { label, requires } : { label });
    }
  }
  if (!rules.length || used.size !== declared.size) return;
  return Object.keys(feedback).length ? {ok: true, value: rules, feedback} : { ok: true, value: rules };
}
