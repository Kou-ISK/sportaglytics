import type { CodeWindowScriptInput, ResolvedButtonScript } from './resolveNames';
import type { ScriptButtonName, compileNativeCodeTitle } from './textProgram';

/** Only verified ID state crosses each boundary. No fixed-point iteration,
 * nested evaluation of another script, or dependency on button ordering. */
export function resolveTitleStates(
  buttons: readonly CodeWindowScriptInput[],
  snapshot: readonly ScriptButtonName[],
  programs: readonly (ReturnType<typeof compileNativeCodeTitle> | undefined)[],
  byId: ReadonlyMap<string, CodeWindowScriptInput | null>,
  evaluate: (
    button: CodeWindowScriptInput, index: number, inputs: readonly ScriptButtonName[],
  ) => [string, ResolvedButtonScript],
) {
  const titles = new Map<number, ResolvedButtonScript>();
  function titlePass(inputs: readonly ScriptButtonName[], guarded: boolean) {
    return inputs.map((item, i): ScriptButtonName => {
      const button = buttons[i];
      const program = programs[i];
      if (!button.nativeCode || button.textScope !== 'native' || !button.native ||
          button.skipEvaluation || !program?.ok || !item.identifier ||
          byId.get(item.identifier) !== button || item.recording !== undefined ||
          !program.value.some(s => s.kind === 'rename') ||
          program.value.some(s => !!s.when) !== guarded ||
          program.value.some(s => s.kind !== 'assign' && s.kind !== 'rename')) return item;
      // Preserve existing title rendering, but do not turn a readable
      // caption on an unverified endpoint into a recording-state provider.
      for (const line of program.value) {
        for (const atom of line.value) {
          if ('id' in atom && atom.kind !== 'button-name') return item;
          if (atom.kind !== 'button-name') continue;
          const anchor = byId.get(atom.id);
          if (anchor?.native && anchor.storedData) continue;
          if (!anchor?.native || anchor.skipEvaluation || anchor.textScope !== 'native' ||
              anchor.scriptSource !== undefined || !anchor.name.trim()) return item;
        }
      }
      const [, result] = evaluate(button, i, inputs);
      titles.set(i, result);
      if (result.status !== 'resolved' ||
          (!result.effects.rename?.trim() && !result.effects.inactiveState)) return item;
      // Waiting for a supported guard means off. A missing source, unknown
      // link or unvalidated arm remains unavailable, never implicitly off.
      if (result.effects.inactiveState && button.nativeCode.recording) return item;
      return { ...item, idRecording: button.nativeCode.recording };
    });
  }
  const codes = titlePass(snapshot, false);
  const observed = titlePass(codes, true);
  return { titles, codes, observed };
}
