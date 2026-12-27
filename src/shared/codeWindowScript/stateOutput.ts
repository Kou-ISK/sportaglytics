import {
  evaluatePath,
  linkedCountDisplay,
  parseOutputPath,
  type OutputContext,
  type WindowRead,
} from './outputPath';
import { stateIndex } from './stateReferences';
import type {
  CodeWindowScriptInput,
  ResolvedButtonScript,
} from './resolveNames';
import type { compileCodeWindowTextProgram } from './textProgram';

type Program = ReturnType<typeof compileCodeWindowTextProgram>;
type Lines = Extract<Program, { ok: true }>['value'];
type Output = string | null;

const nativeLabel = (b: CodeWindowScriptInput) =>
  b.native &&
  b.textScope === 'native' &&
  b.stateLabel &&
  b.nativeLabelValueAnchor &&
  !b.skipEvaluation;
const literal = (text: string) =>
  !!text.trim() && text.length <= 4096 && !/[\\\x00-\x1f]/.test(text);

// Only expose the value of a complete conditional RENAME + SHOW pair.
// No other SHOW, button output, or conditional group drives this source.
// Use the result already evaluated against this tick's recording snapshot.
function readOutput(
  lines: Lines,
  resolved: ResolvedButtonScript | undefined,
): Output | undefined {
  if (resolved?.status !== 'resolved' || !resolved.effects.stateDependent)
    return;
  const first = lines[0]?.kind === 'opacity' ? 1 : 0;
  const init = lines[first];
  if (
    init?.kind !== 'assign' ||
    init.when ||
    init.value.length !== 1 ||
    init.value[0].kind !== 'literal' ||
    init.value[0].value !== '' ||
    lines.length < first + 4
  )
    return;
  const rename = lines[lines.length - 2],
    show = lines[lines.length - 1];
  if (rename?.kind !== 'rename' || rename.pairedColor || show?.kind !== 'show')
    return;
  for (const output of [rename, show]) {
    const [variable] = output.value;
    if (
      output.when ||
      output.value.length !== 1 ||
      variable.kind !== 'variable' ||
      variable.name !== init.name
    )
      return;
  }
  for (const line of lines.slice(first + 1, -2)) {
    const [item] = line.value;
    if (
      line.kind !== 'assign' ||
      line.name !== init.name ||
      !line.when ||
      line.when.paths ||
      !line.when.terms.some((t) => t.recording) ||
      (line.when.operator === 'or' &&
        line.when.terms.some((t) => !t.recording)) ||
      new Set(line.when.terms.map((t) => t.key)).size !==
        line.when.terms.length ||
      line.value.length !== 1 ||
      item.kind !== 'literal' ||
      !literal(item.value)
    )
      return;
  }
  if (lines.some((line) => line.when?.terms.some((t) => t.by !== 'id'))) return;
  const effect = resolved.effects;
  if (effect.inactiveState) return null;
  if (effect.show && effect.show === effect.rename && literal(effect.show))
    return effect.show;
}

// One immutable recording snapshot. Publish only complete SHOW providers,
// by layer, and never use names computed by RENAME as lookup keys.
export function bindStateOutputs(
  buttons: readonly CodeWindowScriptInput[],
  programs: readonly (Program | undefined)[],
  counts: ReadonlyMap<string, number>,
  statuses: Map<string, ResolvedButtonScript>,
  staticOutputs: ReadonlyMap<CodeWindowScriptInput, string>,
  context?: OutputContext,
): WindowRead {
  const index = stateIndex(buttons);
  const outputs = new Map<CodeWindowScriptInput, Output>();
  const relays = new Set<CodeWindowScriptInput>();
  const pending = new Map<
    CodeWindowScriptInput,
    NonNullable<ReturnType<typeof parseOutputPath>>
  >();
  const unique = (b: CodeWindowScriptInput) =>
    !b.scriptIdentifier || counts.get(b.scriptIdentifier) === 1;
  buttons.forEach((b, i) => {
    if (!unique(b) || !nativeLabel(b)) return;
    const status = statuses.get(b.id);
    const program = programs[i];
    if (program?.ok) {
      const value = readOutput(program.value, status);
      if (!context?.source && value !== undefined) outputs.set(b, value);
    }
    if (
      !b.scriptSource ||
      status?.status !== 'blocked' ||
      status.issue.code !== 'unsupported'
    )
      return;
    const path = parseOutputPath(b.scriptSource, true, true);
    if (!path) return;
    const count = linkedCountDisplay(path, context?.source);
    if (count !== undefined) {
      // Display-only terminal. Exclude from the text relay and input sets.
      statuses.set(b.id, {
        status: 'resolved',
        effects: count,
      });
    } else pending.set(b, path);
  });
  const lookup = (byName: boolean, key: string) => {
    const button = (byName ? index.name : index.id).get(key);
    if (
      !button ||
      !unique(button) ||
      !button.native ||
      button.skipEvaluation ||
      button.textScope !== 'native'
    )
      return;
    if (byName && button.scriptSource?.trim() && !relays.has(button)) {
      const status = statuses.get(button.id);
      if (
        status?.status !== 'resolved' ||
        status.effects.rename !== undefined ||
        (status.effects.inactiveState?.writesValue && !outputs.has(button))
      )
        return;
    }
    return button;
  };
  const local: WindowRead = (field, key) => {
    if (field !== 'output' && field !== 'named-output') return;
    const button = lookup(field === 'named-output', key);
    return button && outputs.get(button);
  };
  for (let depth = 0; depth < 8 && pending.size; depth++) {
    const ready = new Map<
      CodeWindowScriptInput,
      NonNullable<ReturnType<typeof evaluatePath>>
    >();
    for (const [b, path] of pending) {
      // Include a static operand alongside an active external reference.
      // Never let a static-only chain grant linked input authority.
      const remote =
        context?.source &&
        path.some(
          (l) =>
            l.condition ||
            l.atoms.some((a) => a.type === 'reference' && a.window),
        );
      const result = evaluatePath(
        path,
        remote
          ? (field, key) => {
              const value = local(field, key);
              if (value !== undefined) return value;
              if (field !== 'output' && field !== 'named-output') return;
              const provider = lookup(field === 'named-output', key);
              return provider &&
                provider !== b &&
                nativeLabel(provider) &&
                statuses.get(provider.id)?.status === 'resolved'
                ? staticOutputs.get(provider)
                : undefined;
            }
          : local,
        context?.source,
      );
      if (result) ready.set(b, result);
    }
    if (!ready.size) break;
    for (const [b, { effects, value }] of ready) {
      pending.delete(b);
      statuses.set(b.id, { status: 'resolved', effects });
      if (value !== undefined) {
        outputs.set(b, value);
        relays.add(b);
      }
      if (context?.source) context.linked.add(b.id);
    }
  }
  if (!context || context.source) return local;
  context.snapshot = {
    name: context.name,
    count(field, key) {
      const b = lookup(field === 'named-output', key);
      if (!b || !b.nativeCode || !b.allowInstanceCount) return;
      const status = statuses.get(b.id);
      if (status?.status !== 'resolved' || !status.effects.instanceCount ||
          status.effects.instanceCount.labelRate) return;
      const value = context.counts?.get(b.id);
      if (value !== undefined && Number.isSafeInteger(value) && value >= 0)
        return value;
    },
    read(field, key) {
      const b = lookup(
        field === 'state' || field === 'named-output' || field === 'identifier',
        key,
      );
      if (!b) return;
      if (field === 'identifier')
        return !b.scriptSource?.trim() &&
          b.scriptIdentifier &&
          literal(b.scriptIdentifier)
          ? b.scriptIdentifier
          : undefined;
      if (field === 'state')
        return !b.scriptSource?.trim() &&
          b.nativeCode &&
          typeof b.recording === 'boolean'
          ? b.recording
            ? '1'
            : '0'
          : undefined;
      if (field === 'name')
        return !b.scriptSource?.trim() && literal(b.name) ? b.name : undefined;
      if (outputs.has(b)) return outputs.get(b);
      // Only the document binder has validated all transitive inputs,
      // including origin, ownership and unclassified links.
      if (nativeLabel(b) && statuses.get(b.id)?.status === 'resolved')
        return staticOutputs.get(b);
    },
  };
  return local;
}
