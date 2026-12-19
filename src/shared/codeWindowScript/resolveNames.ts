import {
  compileCodeWindowTextProgram,
  compileNativeCodeTitle,
  evaluateCodeWindowTextProgram,
} from './textProgram';
import type { ScriptButtonName, ScriptResult, ScriptTextEffects } from './textProgram';

export interface CodeWindowScriptInput {
  id: string;
  name: string;
  scriptIdentifier?: string;
  scriptSource?: string;
  skipEvaluation?: boolean;
  stateLabel?: boolean;
  manualCode?: { activeGuard?: string };
  recording?: boolean;
  native?: boolean;
  /** A projected native label stores the value in its authored primary name. */
  nativeLabelValueAnchor?: boolean;
  paletteFill?: ScriptButtonName['paletteFill'];
}

export type ResolvedButtonScript =
  | { status: 'original' }
  | { status: 'resolved'; effects: ScriptTextEffects }
  | {
      status: 'blocked';
      issue:
        | Extract<ScriptResult<never>, { ok: false }>['issue']
        | { code: 'scripted-dependency'; line: number; identifier: string };
    };

/**
 * Name-only mode for editable templates. Stable authored names are read
 * from one snapshot. A name computed by another script is not an anchor: the
 * native dependency order has not been established and must not be guessed.
 */
export const resolveCodeWindowNames = (
  buttons: readonly CodeWindowScriptInput[],
): ReadonlyMap<string, ResolvedButtonScript> => {
  const counts = new Map<string, number>();
  const unstableNames = new Set<string>();
  const programs = buttons.map(
    ({ scriptSource, skipEvaluation, stateLabel, native, manualCode }) => {
      if (skipEvaluation || !scriptSource?.trim()) return undefined;
      if (manualCode && native) return compileNativeCodeTitle(scriptSource);
      return compileCodeWindowTextProgram(
        scriptSource,
        stateLabel && native ? 'native' : stateLabel,
      );
    },
  );
  const snapshot = buttons.map(
    ({ name, scriptIdentifier, scriptSource }, i) => {
      if (scriptIdentifier) {
        counts.set(scriptIdentifier, (counts.get(scriptIdentifier) ?? 0) + 1);
        const program = programs[i];
        // A self-contained group change cannot alter a native label's
        // primary value. Evaluate without other IDs to reject even indirect
        // dependencies. No ordering between button programs is assumed.
        const groupOnly =
          buttons[i].nativeLabelValueAnchor &&
          name.trim() &&
          program?.ok &&
          program.value.some((statement) => statement.kind === 'renameGroup')
            ? evaluateCodeWindowTextProgram(program.value, [], name)
            : undefined;
        const stableGroup =
          groupOnly?.ok &&
          groupOnly.value.renameGroup?.trim() &&
          groupOnly.value.rename === undefined;
        // SHOW writes an output, not the button name.
        if (
          scriptSource?.trim() &&
          (!program?.ok ||
            program.value.some(
              (s) =>
                s.kind === 'opacity' ||
                s.kind === 'color' ||
                s.kind === 'rename' ||
                (s.kind === 'renameGroup' && !stableGroup),
            ))
        )
          unstableNames.add(scriptIdentifier);
      }
      return {
        name,
        identifier: scriptIdentifier,
        recording: buttons[i].recording,
        paletteFill: scriptSource === undefined && !buttons[i].skipEvaluation
          ? buttons[i].paletteFill
          : undefined,
        native: buttons[i].native,
      };
    },
  );
  return new Map(
    buttons.map((button, i): [string, ResolvedButtonScript] => {
      const program = programs[i];
      if (!program) return [button.id, { status: 'original' }];
      if (!program.ok)
        return [button.id, { status: 'blocked', issue: program.issue }];
      const evaluation = evaluateCodeWindowTextProgram(
        program.value,
        snapshot,
        button.name,
        button.native,
        button.native ? button.manualCode : undefined,
      );
      if (!evaluation.ok)
        return [button.id, { status: 'blocked', issue: evaluation.issue }];
      for (const statement of program.value) {
        for (const operand of statement.value) {
          if (
            operand.kind === 'button-name' &&
            counts.get(operand.id) === 1 &&
            unstableNames.has(operand.id)
          )
            return [
              button.id,
              {
                status: 'blocked',
                issue: {
                  code: 'scripted-dependency',
                  line: statement.line,
                  identifier: operand.id,
                },
              },
            ];
        }
      }
      return [button.id, { status: 'resolved', effects: evaluation.value }];
    }),
  );
};
