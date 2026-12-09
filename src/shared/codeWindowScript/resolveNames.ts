import {
  compileCodeWindowTextProgram,
  evaluateCodeWindowTextProgram,
} from './textProgram';
import type { ScriptResult, ScriptTextEffects } from './textProgram';

export interface CodeWindowScriptInput {
  id: string;
  name: string;
  scriptIdentifier?: string;
  scriptSource?: string;
  skipEvaluation?: boolean;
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
  const programs = buttons.map(({ scriptSource, skipEvaluation }) =>
    !skipEvaluation && scriptSource?.trim()
      ? compileCodeWindowTextProgram(scriptSource)
      : undefined,
  );
  const snapshot = buttons.map(
    ({ name, scriptIdentifier, scriptSource }, i) => {
      if (scriptIdentifier) {
        counts.set(scriptIdentifier, (counts.get(scriptIdentifier) ?? 0) + 1);
        const program = programs[i];
        // SHOW writes an output, not the button name. Never classify raw text
        // or an inert imported script as a safe dependency.
        if (
          scriptSource?.trim() &&
          (!program?.ok ||
            program.value.some(
              (s) => s.kind === 'rename' || s.kind === 'renameGroup',
            ))
        )
          unstableNames.add(scriptIdentifier);
      }
      return { name, identifier: scriptIdentifier };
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
