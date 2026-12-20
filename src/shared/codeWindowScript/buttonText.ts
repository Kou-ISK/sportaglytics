import type { CodeWindowScriptInput } from './resolveNames';
import {
  evaluateCodeWindowTextProgram,
  type compileCodeWindowTextProgram,
  type ScriptButtonName,
  type ScriptResult,
} from './textProgram';

export type TextScope = 'native' | 'local';
export type TextReader = (
  kind: 'button-name' | 'button-output',
  id: string,
  line: number,
) => ScriptResult<string>;

const safe = (value: string) =>
  value.trim().length > 0 &&
  value.length <= 4096 &&
  !/[\\\x00-\x1f]/.test(value);

/** Read one immutable document. A SHOW provider may reference plain stored
 * names, never another output. Order, rendered titles and cached values do
 * not participate. An unresolved provider has no output, even when named. */
export function bindButtonText(
  buttons: readonly CodeWindowScriptInput[],
  programs: readonly (
    | ReturnType<typeof compileCodeWindowTextProgram>
    | undefined
  )[],
  counts: ReadonlyMap<string, number>,
): (button: CodeWindowScriptInput) => TextReader | undefined {
  const plain = new Map<string, ScriptButtonName>();
  const outputs = new Map<string, { name: string; value: string }>();
  const owners = new Map<string, TextScope>();
  const eligible = (button: CodeWindowScriptInput) =>
    button.textScope &&
    button.scriptIdentifier &&
    !button.skipEvaluation &&
    counts.get(button.scriptIdentifier) === 1 &&
    safe(button.name);
  for (const button of buttons) {
    const { textScope, scriptIdentifier: id } = button;
    if (!textScope || !id || !eligible(button)) continue;
    owners.set(id, textScope);
    if (!button.scriptSource?.trim())
      plain.set(id, { identifier: id, name: button.name });
  }
  buttons.forEach((button, index) => {
    const program = programs[index];
    const { scriptIdentifier: id, textScope } = button;
    if (!textScope || !id || !eligible(button) || !program?.ok) return;
    const lines = program.value;
    if (lines[lines.length - 1]?.kind !== 'show') return;
    const anchors = new Map<string, ScriptButtonName>();
    const variables = new Set<string>();
    for (const [i, statement] of lines.entries()) {
      if (
        statement.when ||
        (i !== lines.length - 1 && statement.kind !== 'assign')
      )
        return;
      if (statement.kind === 'assign') {
        const key = statement.name.toUpperCase();
        if (variables.has(key)) return;
        variables.add(key);
      }
      for (const atom of statement.value) {
        if (atom.kind === 'button-output') return;
        if (atom.kind !== 'button-name') continue;
        const anchor = plain.get(atom.id);
        if (!anchor || owners.get(atom.id) !== textScope) return;
        anchors.set(atom.id, anchor);
      }
    }
    const result = evaluateCodeWindowTextProgram(
      lines,
      [...anchors.values()],
      button.name,
    );
    if (result.ok && result.value.show && safe(result.value.show))
      outputs.set(id, { name: button.name, value: result.value.show });
  });
  return (button) => {
    const scope = button.textScope;
    if (!scope || button.skipEvaluation) return;
    return (kind, id, line) => {
      const value =
        kind === 'button-output'
          ? outputs.get(id)?.value
          : plain.get(id)?.name ?? outputs.get(id)?.name;
      if (owners.get(id) === scope && value !== undefined)
        return { ok: true, value };
      const count = counts.get(id);
      return {
        ok: false,
        issue: {
          line,
          identifier: id,
          code: !count
            ? 'missing-id'
            : count > 1
              ? 'ambiguous-id'
              : 'unsupported',
        },
      };
    };
  };
}
