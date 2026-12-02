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
        | { code: 'scripted-dependency'; line: number };
    };

/**
 * Name-only mode for editable templates. Names of nonscripted anchors are read
 * from one snapshot. A name computed by another script is not an anchor: the
 * native dependency order has not been established and must not be guessed.
 */
export const resolveCodeWindowNames = (
  buttons: readonly CodeWindowScriptInput[],
): ReadonlyMap<string, ResolvedButtonScript> => {
  const counts = new Map<string, number>();
  const scriptedIdentifiers = new Set<string>();
  const snapshot = buttons.map(({ name, scriptIdentifier, scriptSource }) => {
    if (scriptIdentifier) {
      counts.set(scriptIdentifier, (counts.get(scriptIdentifier) ?? 0) + 1);
      if (scriptSource?.trim()) scriptedIdentifiers.add(scriptIdentifier);
    }
    return { name, identifier: scriptIdentifier };
  });
  return new Map(
    buttons.map((button): [string, ResolvedButtonScript] => {
      if (button.skipEvaluation || !button.scriptSource?.trim())
        return [button.id, { status: 'original' }];
      const program = compileCodeWindowTextProgram(button.scriptSource);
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
            scriptedIdentifiers.has(operand.id)
          )
            return [
              button.id,
              {
                status: 'blocked',
                issue: { code: 'scripted-dependency', line: statement.line },
              },
            ];
        }
      }
      return [button.id, { status: 'resolved', effects: evaluation.value }];
    }),
  );
};
