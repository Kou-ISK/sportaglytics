import {conditionsFor, readStateGroup} from './stateGroups';
import type { TextReader } from './buttonText';
import { exclusiveWrites, isReservedVariable, readStateDeclaration, type StateReference } from './stateReferences';
import { compileCodeWindowTextProgram, parseCommand, tokenize, type ScriptResult } from './textProgram';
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
  valueInput?: true;
  /** Negated test generated solely to make OR branches disjoint. */
  partition?: true;
  recording: boolean;
}

export type ActivationRule = {
  label: ActivationLabel;
  /** Alternatives of a single validated passive assignment share a tracker. */
  choiceLine?: number;
  /** Already bound to distinct independent Codes in this document. */
  requires?: readonly Requirement[];
};
export type ActivationRules = readonly ActivationRule[];

const validText = (s: string): boolean =>
  !!s && s === s.trim() && s.length <= 4096 && !/[\\\x00-\x1f]/.test(s);

function readPredicate(
  body: string, aliases: ReadonlyMap<string, StateReference>, used: Set<string>, nativeState: boolean, allowSelector=false,
) {
  const group = readStateGroup(body,aliases,nativeState,undefined,allowSelector);
  if (!group || group.terms.length >= 32) return;
  for (const name of group.variables) used.add(name);
  return {yes:conditionsFor(group,'yes'), no:conditionsFor(group,'no'), rest:group.rest};
}

// Exactly one positive self term authorizes an activation. Other terms
// describe a snapshot, never listeners on the referenced buttons.
function readGuard(
  text: string, identifier: string,
  aliases: ReadonlyMap<string, StateReference>, selfNames: ReadonlyMap<string, string>,
  used: Set<string>, nativeState: boolean, selfName?: string, passive = false,
) {
  const start = /^if\s*\(\s*/i.exec(text);
  if (!start) return;
  const group = readStateGroup(text.slice(start[0].length), aliases, nativeState, selfNames);
  if (!group) return;
  for (const name of group.variables) used.add(name);
  const self = (term: StateCheck) => term.key === (term.by === 'id' ? identifier : selfName);
  const own = group.terms.filter(self);
  // Every possible path to a write must require this exact positive
  // activation. A negation introduced by splitting OR cannot authorize it.
  // Passive writes with alternatives must retain an explicit positive
  // anchor in every branch. Split tests never establish button roles.
  const split = passive && group.yes.length > 1;
  if (split && (!group.grouped || !group.yes[0].some(i=>i>0 && group.yes.every(p=>p.includes(i))))) return;
  if (passive ? own.length || group.terms.some(t=>!t.recording) :
      own.length !== 1 || !own[0].recording) return;
  const alternatives: StateCheck[][] = [];
  for (const terms of conditionsFor(group,'yes')) {
    if (!passive && !terms.some(t=>self(t) && t.recording)) return;
    alternatives.push(terms.filter(t=>!self(t)));
  }
  return {alternatives, split, rest: group.rest};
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
    nativeState?: boolean;
    passive?: boolean;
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
  // Resolve both arms against exactly the same immutable inputs as plain
  // assignments. A conditional value never becomes an input to another.
  type Command = Extract<ReturnType<typeof parseCommand>, { ok: true }>['value'];
  const render = (assignment: Command, line: number): ScriptResult<string> | undefined => {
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
        const result = readText(atom.kind, atom.id, line);
        if (!result.ok) return result;
        value += result.value;
      }
      if (value.length > 4096) return;
    }
    if (!validText(value)) return;
    return { ok: true, value };
  };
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
      const result = render(assignment, index + 1);
      if (!result?.ok) return result;
      constants.set(variable, result.value);
      continue;
    }
    const prefix = names && /^if\s*\(\s*/i.exec(text);
    if (prefix && /,\s*exit\s*\)$/i.test(text)) {
      if (rules.length || Object.keys(feedback).length) return;
      const predicate = readPredicate(text.slice(prefix[0].length), aliases, used, names?.nativeState === true);
      if (!predicate || !/^\s*exit\s*\)$/i.test(predicate.rest)) return;
      const next = predicate.no;
      if (paths.length * next.length > 32) return;
      paths = paths.flatMap(path => next.map(extra => [...path, ...extra]));
      if (paths.some(path => path.length >= 32)) return;
      continue;
    }
    const first = prefix && readPredicate(text.slice(prefix[0].length), aliases, used, names?.nativeState === true, !names.passive);
    if (first && /^\s*\$/.test(first.rest) && text.endsWith(')')) {
      if (paths[0].length || rules.length || Object.keys(feedback).length || declared.size >= 32) return;
      const line = index + 1;
      const body = tokenize(first.rest.slice(0, -1), line);
      if (!body.ok) return;
      const split = body.value.findIndex(token => token.kind === ',');
      if (split < 0) return;
      const yes = parseCommand(body.value.slice(0, split), line, true);
      const no = parseCommand(body.value.slice(split + 1), line, true);
      if (!yes.ok || !no.ok || yes.value.kind !== 'assign' || no.value.kind !== 'assign' ||
          yes.value.name !== no.value.name) return;
      const variable = yes.value.name;
      const key = variable.toUpperCase();
      if (declared.has(key) || isReservedVariable(key)) return;
      const left = render(yes.value, line);
      if (!left?.ok) return left;
      const right = render(no.value, line);
      if (!right?.ok) return right;
      declared.add(key);
      choices.set(variable, [
        ...first.yes.map(condition => ({ name: left.value, condition })),
        ...first.no.map(condition => ({ name: right.value, condition })),
      ]);
      continue;
    }
    const guard = readGuard(text, identifier, aliases, selfNames, used, names?.nativeState === true, names?.self, names?.passive);
    if (!guard) return;
    // A single positive self guard can also paint the button. Display
    // never drives activation and cannot grant permission for a write.
    if (names && guard.alternatives.length === 1 && !guard.alternatives[0].length && !paths[0].length) {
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
    if (rules.length + variants.length * paths.length * guard.alternatives.length > 32) return;
    const before = rules.length;
    for (const path of paths) for (const branch of guard.alternatives) for (const variant of variants) {
      const peers = [...path, ...branch, ...variant.condition];
      if (peers.length >= 32) return;
      const label = { group, name: variant.name, trackingId: write[5] };
      const requires: Requirement[] = [];
      const seen = new Map<string, StateCheck>();
      const choiceInputs = new Set<string>();
      let compatible = true;
      for (const [position, term] of peers.entries()) {
        const { by, key, recording } = term;
        if (key === (by === 'id' ? identifier : names?.self) ||
            (by === 'id' && !/^[A-Za-z0-9_]+$/.test(key))) return;
        const byName = by === 'name';
        const buttonId = byName ? names?.controls.get(key) : controls.get(key);
        const count = counts.get(key);
        const named = byName ? names?.index.get(key) : undefined;
        if (!buttonId || (byName ? named === null || named === undefined : count !== 1)) {
          const code = byName
            ? !names?.index.has(key) ? 'missing-name' :
              named === null ? 'ambiguous-name' : 'unavailable-name'
            : !count ? 'missing-id' : count > 1 ? 'ambiguous-id' : 'unsupported';
          return { ok: false, issue: { line: index + 1, identifier: key, code } };
        }
        // Join the value choice to its guarded write on the same snapshot.
        // Only the exact same read across the two may overlap. An alias of
        // a different namespace or a repeated term within either is unsafe.
        const inChoice = position >= path.length + branch.length;
        const partition = guard.split && position >= path.length && !inChoice && !recording;
        const prior = seen.get(buttonId);
        if (prior) {
          if (names?.passive || !inChoice || choiceInputs.has(buttonId) || prior.by !== by || prior.key !== key) return;
          if (prior.recording !== recording) compatible = false;
        }
        if (inChoice) choiceInputs.add(buttonId);
        if (prior) continue;
        seen.set(buttonId, term);
        requires.push({ buttonId, identifier: key, recording, ...(byName ? { byName: true } : {}), ...(inChoice && names?.passive && {valueInput: true as const}), ...(partition && {partition: true as const}) });
      }
      // Validate even the remaining terms of a contradictory path first.
      if (!compatible) continue;
      // Mutually exclusive variants may share a per-instance tracking ID.
      // Two simultaneously eligible writes still invalidate the program.
      if (!reserve(label.trackingId, new Map(requires.map(r => [r.buttonId, r.recording])))) return;
      rules.push(requires.length ? { label, requires, ...((choice || guard.split) && names?.passive && {choiceLine:index+1}) } : { label });
    }
    if (before === rules.length) return;
  }
  if (!rules.length || used.size !== declared.size) return;
  return Object.keys(feedback).length ? {ok: true, value: rules, feedback} : { ok: true, value: rules };
}
