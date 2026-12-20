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

// A label may use the same snapshot for its value and group. Pending
// outputs disable the whole label, including any fixed prefix/suffix.
// Ineligible operands leave the original blocked diagnostic intact.
function consume(
  lines: Lines,
  outputs: ReadonlyMap<string, Output>,
): ResolvedButtonScript | undefined {
  if (!lines.length || lines.length > 2) return;
  const effects: { rename?: string; renameGroup?: string } = {};
  let waiting = false;
  let provider: string | undefined;
  for (const line of lines) {
    if (
      (line.kind !== 'rename' && line.kind !== 'renameGroup') ||
      line.when ||
      effects[line.kind] !== undefined
    )
      return;
    let text = '';
    let pending = false;
    for (const atom of line.value) {
      if (atom.kind === 'literal') text += atom.value;
      else if (atom.kind === 'button-output') {
        const value = outputs.get(atom.id);
        if (value === undefined) return;
        if (provider !== undefined && provider !== atom.id) return;
        provider = atom.id;
        if (value === null) pending = true;
        else text += value;
      } else return;
      if (text.length > 4096) return;
    }
    if (pending ? /[\\\x00-\x1f]/.test(text) : !literal(text)) return;
    waiting ||= pending;
    effects[line.kind] = text;
  }
  if (!provider) return;
  if (waiting)
    return {
      status: 'resolved',
      effects: {
        stateDependent: true,
        rename: '',
        inactiveState: {
          writesValue: effects.rename !== undefined,
          writesGroup: effects.renameGroup !== undefined,
        },
      },
    };
  return { status: 'resolved', effects: { stateDependent: true, ...effects } };
}

/** A separate, one-way binding pass. A consumer cannot itself be an
 * output source or drive code activation. Nothing survives a snapshot. */
export function bindStateOutputs(
  buttons: readonly CodeWindowScriptInput[],
  programs: readonly (Program | undefined)[],
  counts: ReadonlyMap<string, number>,
  statuses: Map<string, ResolvedButtonScript>,
): void {
  const outputs = new Map<string, Output>();
  buttons.forEach((b, i) => {
    const id = b.scriptIdentifier;
    const program = programs[i];
    if (!id || counts.get(id) !== 1 || !nativeLabel(b) || !program?.ok) return;
    const value = readOutput(program.value, statuses.get(b.id));
    if (value !== undefined) outputs.set(id, value);
  });
  if (!outputs.size) return;
  buttons.forEach((b, i) => {
    const program = programs[i];
    const status = statuses.get(b.id);
    if (
      !nativeLabel(b) ||
      (b.scriptIdentifier !== undefined &&
        counts.get(b.scriptIdentifier) !== 1) ||
      !program?.ok ||
      status?.status !== 'blocked' ||
      status.issue.code !== 'unsupported'
    )
      return;
    const result = consume(program.value, outputs);
    if (result) statuses.set(b.id, result);
  });
}
