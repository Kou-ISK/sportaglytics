import { readButtonEffects } from './buttonPresentation';
import type { TextReader } from './buttonText';
import type { CodeWindowScriptInput } from './resolveNames';
import type { stateIndex } from './stateReferences';
import { compileCodeWindowTextProgram } from './textProgram';

export function bindDisplayText(
  buttons: readonly CodeWindowScriptInput[],
  index: ReturnType<typeof stateIndex<CodeWindowScriptInput>>,
  textFor: (button: CodeWindowScriptInput, display: boolean) => TextReader | undefined,
) {
  // A separate, disposable graph for inert displays. Never publish its
  // values to a recorder, state source, rename or automatic label.
  const paints = new Map<CodeWindowScriptInput, string>();
  const displayReader = (button: CodeWindowScriptInput): TextReader | undefined => {
    const read = textFor(button, true);
    if (!button.paintOnly || !button.native || !read) return read;
    return (kind, key, line) => {
      const target = kind === 'button-output' ? index.id.get(key)
        : kind === 'code-output' ? index.name.get(key) : undefined;
      const value = target && target !== button && paints.get(target);
      return value ? { ok: true, value } : read(kind, key, line);
    };
  };
  const pending = new Set(buttons.filter(button => {
    if (!button.paintOnly || !button.native || !button.scriptSource) return false;
    const program = compileCodeWindowTextProgram(button.scriptSource);
    return program.ok && program.value.length > 0 &&
      program.value.every((s, i) => !s.when &&
        s.kind === (i === program.value.length - 1 ? 'show' : 'assign'));
  }));
  // Commit complete layers to keep stacking order irrelevant. The final
  // pass below can receive a value but never forward another layer.
  for (let depth = 0; depth < 7 && pending.size; depth++) {
    const ready = new Map<CodeWindowScriptInput, string>();
    for (const button of pending) {
      const effects = readButtonEffects(button, index, displayReader(button));
      const value = effects?.presentation?.output;
      if (value?.trim()) ready.set(button, value);
    }
    if (!ready.size) break;
    for (const [button, value] of ready) {
      paints.set(button, value);
      pending.delete(button);
    }
  }
  return displayReader;
}
