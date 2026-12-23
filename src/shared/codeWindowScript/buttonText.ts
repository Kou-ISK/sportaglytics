import type { CodeWindowScriptInput } from './resolveNames';
import type { stateIndex } from './stateReferences';
import {
  evaluateCodeWindowTextProgram,
  type compileCodeWindowTextProgram,
  type ScriptButtonName,
  type ScriptResult,
} from './textProgram';

export type TextScope = 'native' | 'local';
export type TextReference = 'button-name' | 'button-output' | 'code-output' | 'code-id';
export type TextReader = (
  kind: TextReference,
  key: string,
  line: number,
) => ScriptResult<string>;

const safe = (value: string) =>
  value.trim().length > 0 &&
  value.length <= 4096 &&
  !/[\\\x00-\x1f]/.test(value);

type Program = ReturnType<typeof compileCodeWindowTextProgram>;
type Input = CodeWindowScriptInput;
type Index = ReturnType<typeof stateIndex<Input>>;

/** Only immutable assignments and a single final SHOW supply text.
 * Never index a projected title, a prior tick, or an unverified endpoint. */
export function bindButtonText(
  buttons: readonly Input[],
  programs: readonly (Program | undefined)[],
  index: Index,
  verifiedWriters?: ReadonlySet<Input>,
): { forButton: (button: Input, display?: boolean) => TextReader | undefined; staticOutputs: ReadonlyMap<Input,string> } {
  const outputs = new Map<Input, string>();
  const eligible = (button: Input) =>
    button.textScope &&
    !button.skipEvaluation &&
    (!button.scriptIdentifier || index.id.get(button.scriptIdentifier) === button) &&
    safe(button.name);

  const forButton = (button: Input, display = false): TextReader | undefined => {
    // Only the final paint pass can opt in. Never admit this reader
    // to eligible(), the output graph, or the verified writers.
    const passive = display && button.paintOnly && button.native;
    const scope = passive ? 'native' : button.textScope;
    if (!scope || (button.skipEvaluation && !passive)) return;
    return (kind, key, line) => {
      if (kind === 'button-name' && scope === 'native' && button.native) {
        const data = index.id.get(key);
        if (data?.native && data !== button && data.storedData && safe(data.name))
          return { ok: true, value: data.name };
      }
      const named = kind === 'code-output' || kind === 'code-id';
      const target = (named ? index.name : index.id).get(key);
      // A fully checked ADD LABEL program cannot change its authored name
      // or ID. It can still change SHOW. Never expose that live output here.
      const identity = (kind === 'button-name' || kind === 'code-id') &&
        scope === 'native' && button.native && target && verifiedWriters?.has(target);
      if (target && target !== button && target.textScope === scope &&
          eligible(target) && (!target.scriptSource?.trim() || outputs.has(target) || identity)) {
        const value = kind === 'code-id' ? target.scriptIdentifier
          : kind === 'button-name' ? target.name : outputs.get(target);
        if (value && safe(value)) return { ok: true, value };
      }
      const code = target === undefined ? (named ? 'missing-name' : 'missing-id')
        : target === null ? (named ? 'ambiguous-name' : 'ambiguous-id')
          : 'unsupported';
      return { ok: false, issue: { line, identifier: key, code } };
    };
  };

  const pending = new Map<Input, () => ScriptResult<string>>();
  buttons.forEach((button, i) => {
    const program = programs[i];
    if (!eligible(button) || !program?.ok) return;
    const lines = program.value;
    if (lines[lines.length - 1]?.kind !== 'show') return;
    const anchors = new Map<string, ScriptButtonName>();
    const variables = new Set<string>();
    for (const [j, statement] of lines.entries()) {
      if (statement.when || (j !== lines.length - 1 && statement.kind !== 'assign')) return;
      if (statement.kind === 'assign') {
        const key = statement.name.toUpperCase();
        if (variables.has(key)) return;
        variables.add(key);
      }
      for (const atom of statement.value) {
        if (atom.kind !== 'button-name') continue;
        const anchor = index.id.get(atom.id);
        if (button.textScope === 'native' && button.native && anchor?.native && anchor.storedData) {
          anchors.set(atom.id, { identifier: atom.id, name: anchor.name });
          continue;
        }
        if (!anchor || !eligible(anchor) || anchor.scriptSource?.trim() ||
            anchor.textScope !== button.textScope) return;
        anchors.set(atom.id, { identifier: atom.id, name: anchor.name });
      }
    }
    const read = forButton(button);
    const names = [...anchors.values()];
    pending.set(button, () => {
      const result = evaluateCodeWindowTextProgram(
        lines, names, button.name, button.native, undefined, read,
      );
      if (!result.ok) return result;
      const value = result.value.show;
      return value && safe(value) ? { ok: true, value }
        : { ok: false, issue: { code: 'unsupported', line: 1 } };
    });
  });

  // Publish one complete layer at a time. Cycles and excessively deep
  // dependencies remain unresolved regardless of canvas stacking order.
  for (let depth = 0; depth < 8 && pending.size; depth++) {
    const ready = new Map<Input, string>();
    for (const [button, evaluate] of pending) {
      const result = evaluate();
      if (result.ok) ready.set(button, result.value);
    }
    if (!ready.size) break;
    for (const [button, value] of ready) {
      outputs.set(button, value);
      pending.delete(button);
    }
  }
  return { forButton, staticOutputs: outputs };
}
