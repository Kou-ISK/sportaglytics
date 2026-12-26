import type { TextEdit } from './rewriteButtonText';
import { compileCodeWindowTextProgram } from './textProgram';

// A conditional label may read immutable STATE aliases declared above the
// writes. Validate both complete programs. The source edit must produce
// precisely the requested changes to the compiler's terms and text atoms.
export function rewriteNativeLabel(
  source: string,
  edit: TextEdit,
): string | null {
  const compile = (text: string) =>
    compileCodeWindowTextProgram(text, 'native', false, undefined, true);
  const parsed = compile(source);
  if (!parsed.ok || !parsed.value.some((s) => s.when)) return null;
  const expected = structuredClone(parsed.value);
  let changed = false;
  for (const line of expected) {
    if (
      line.kind === 'color' ||
      line.kind === 'opacity' ||
      (line.kind === 'rename' && line.pairedColor)
    )
      return null;
    if (edit.kind === 'reference') {
      for (const term of line.when?.terms ?? []) {
        if (term.by !== 'id') continue;
        const name = edit.ids.get(term.key);
        if (name) {
          term.key = name;
          changed = true;
        }
      }
    }
    for (const atom of line.value) {
      if (
        edit.kind === 'reference' &&
        (atom.kind === 'button-name' || atom.kind === 'button-output')
      ) {
        const name = edit.ids.get(atom.id);
        if (name) {
          atom.id = name;
          changed = true;
        }
      }
      if (
        edit.kind === 'literal' &&
        atom.kind === 'literal' &&
        atom.value.includes(edit.needle)
      ) {
        if (line.kind === 'assign') return null;
        const count = atom.value.split(edit.needle).length - 1;
        if (
          atom.value.length +
            count * (edit.replacement.length - edit.needle.length) >
          4096
        )
          return null;
        atom.value = atom.value.split(edit.needle).join(edit.replacement);
        if (!atom.value.trim() || atom.value.includes('${')) return null;
        changed = true;
      }
    }
  }
  if (!changed) return null;
  let remaining =
    edit.kind === 'literal' ? source.split(edit.needle).length - 1 : 0;
  let size = source.length;
  const next = source
    .split(/(\r\n|\r|\n)/)
    .map((line) => {
      if (line.trimStart().startsWith('//')) return line;
      return line.replace(
        /"[^"\r\n]*"|'[^'\r\n]*'/g,
        (quoted: string, offset: number) => {
          const value = quoted.slice(1, -1);
          const prefix = line.slice(0, offset);
          const byName =
            /\bbutton\s+$/i.test(prefix) &&
            /^\s+state\b/i.test(line.slice(offset + quoted.length));
          const ref = /(?:[#@]|\bbutton(?:\s+name)?)\s*$/i.test(prefix);
          let after = value;
          if (edit.kind === 'reference') {
            if (!ref || byName) return quoted;
            after = edit.ids.get(value) ?? value;
          } else {
            if (ref || !value.includes(edit.needle)) return quoted;
            const parts = value.split(edit.needle);
            if (
              size +
                (parts.length - 1) *
                  (edit.replacement.length - edit.needle.length) >
              16384
            )
              return quoted;
            remaining -= parts.length - 1;
            after = parts.join(edit.replacement);
          }
          size += after.length - value.length;
          return quoted[0] + after + quoted[0];
        },
      );
    })
    .join('');
  if (remaining || size > 16384) return null;
  const result = compile(next);
  return result.ok && JSON.stringify(result.value) === JSON.stringify(expected)
    ? next
    : null;
}
