import { isReservedVariable } from './stateReferences';
import { opaquePaletteColor } from './textProgram';
import type { CodeWindowScriptInput } from './resolveNames';
import type { ScriptResult } from './textProgram';

type ColorRef = { id: string; line: number };
type Highlight = { active: ColorRef; idle?: ColorRef };

/** Hudl Count Events & Possession and Time Label. Consume the entire
 * program. The variable is immutable and cannot be used as script text. */
export function readHighlight(source: string): Highlight | undefined {
  if (source.length > 16_384) return;
  const raw = source.split(/\r\n|\n|\r/);
  if (raw.length > 128) return;
  const lines = raw
    .map((s, i) => ({ text: s.trim(), line: i + 1 }))
    .filter((s) => s.text && !s.text.startsWith('//'));
  if (lines.length !== 2 && lines.length !== 3) return;
  let idle: ColorRef | undefined;
  if (lines.length === 3) {
    const match = /^button\s+color\s+#(["'])([A-Za-z0-9]+)\1$/i.exec(
      lines[0].text,
    );
    if (!match) return;
    idle = { id: match[2], line: lines[0].line };
  }
  const [binding, condition] = lines.slice(-2);
  const declaration =
    /^\$([A-Za-z_][A-Za-z0-9_]*)\s*=\s*\(\s*\$this_button\s*\)$/i.exec(
      binding.text,
    );
  if (!declaration || isReservedVariable(declaration[1])) return;
  const match =
    /^if\s*\(\s*button\s+\$([A-Za-z_][A-Za-z0-9_]*)\s+state\s*(?:=\s*1|(?:!=|>)\s*0)\s*,\s*button\s+color\s+#(["'])([A-Za-z0-9]+)\2\s*\)$/i.exec(
      condition.text,
    );
  if (!match || match[1] !== declaration[1]) return;
  return { idle, active: { id: match[3], line: condition.line } };
}

/** Resolve static inputs before exposing a Code's STATE to other controls.
 * No evaluation order, other button programs, local colors or rendered text. */
export function bindActiveCodeColors(
  buttons: readonly CodeWindowScriptInput[],
): Map<number, ScriptResult<string | undefined>> {
  const results = new Map<number, ScriptResult<string | undefined>>();
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  const byId = new Map<string, CodeWindowScriptInput | null>();
  for (const button of buttons) {
    if (seen.has(button.name)) duplicates.add(button.name);
    seen.add(button.name);
    const id = button.scriptIdentifier;
    if (id) byId.set(id, byId.has(id) ? null : button);
  }
  const resolve = ({ id, line }: ColorRef): ScriptResult<string> => {
    const anchor = byId.get(id);
    if (!anchor)
      return {
        ok: false,
        issue: {
          line,
          identifier: id,
          code: anchor === null ? 'ambiguous-id' : 'missing-id',
        },
      };
    const color =
      anchor.native &&
      (anchor.storedData || !anchor.skipEvaluation) &&
      anchor.scriptSource === undefined
        ? opaquePaletteColor(anchor.storedData?.fill ?? anchor.paletteFill)
        : undefined;
    if (!color)
      return {
        ok: false,
        issue: { line, identifier: id, code: 'unsupported' },
      };
    return { ok: true, value: color };
  };
  buttons.forEach(
    ({ native, nativeCode, skipEvaluation, name, scriptSource }, i) => {
      if (
        !native ||
        skipEvaluation ||
        typeof nativeCode?.recording !== 'boolean' ||
        !scriptSource
      )
        return;
      const script = readHighlight(scriptSource);
      if (!script) return;
      if (!name.trim() || duplicates.has(name)) {
        results.set(i, {
          ok: false,
          issue: {
            line: script.active.line,
            code: name.trim() ? 'ambiguous-name' : 'missing-name',
          },
        });
        return;
      }
      const idle = script.idle && resolve(script.idle);
      const active = resolve(script.active);
      if (idle && !idle.ok) results.set(i, idle);
      else if (!active.ok) results.set(i, active);
      else
        results.set(i, {
          ok: true,
          value: nativeCode.recording ? active.value : idle?.value,
        });
    },
  );
  return results;
}
