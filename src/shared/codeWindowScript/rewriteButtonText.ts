import { rewriteNativeLabel } from './rewriteNativeLabel';
import { compileCodeWindowTextProgram } from './textProgram';

export type TextEdit =
  | { kind: 'literal'; needle: string; replacement: string }
  | {
      kind: 'reference';
      ids: ReadonlyMap<string, string>;
      destinations: ReadonlySet<string>;
    };

// Do not parse another language here. Pair each quoted range with its atom
// from the text compiler. Conditions and other command families stay read-only.
export function rewriteButtonText(
  source: string,
  edit: TextEdit,
  nativeLabel = false,
): string | null {
  if (source.length > 16_384) return null;
  const quotes = /"([^"\r\n]*)"|'([^'\r\n]*)'/g;
  if (edit.kind === 'reference') {
    let relevant = false;
    for (const match of source.matchAll(quotes)) {
      const text = match[1] ?? match[2];
      // An unresolved reference must never spring to life after an ID change.
      if (edit.destinations.has(text)) return null;
      if (edit.ids.has(text)) relevant = true;
    }
    if (!relevant) return source;
  }
  const program = compileCodeWindowTextProgram(source);
  if (!program.ok) return nativeLabel ? rewriteNativeLabel(source, edit) : null;
  const lines = source.split(/(\r\n|\r|\n)/);
  let remaining =
    edit.kind === 'literal' ? source.split(edit.needle).length - 1 : 0;
  for (const statement of program.value) {
    if (
      statement.when ||
      statement.kind === 'color' ||
      statement.kind === 'opacity'
    )
      return null;
    const index = (statement.line - 1) * 2;
    const atoms = statement.value.filter(
      (a) => a.kind !== 'variable' && a.kind !== 'this-button',
    );
    let cursor = 0;
    let size = lines[index].length;
    let invalid = false;
    lines[index] = lines[index].replace(quotes, (quoted: string) => {
      const value = quoted.slice(1, -1);
      const atom = atoms[cursor++];
      if (!atom || (atom.kind === 'literal' ? atom.value : atom.id) !== value) {
        invalid = true;
        return quoted;
      }
      let after = value;
      if (edit.kind === 'reference') {
        if (atom.kind === 'button-name' || atom.kind === 'button-output')
          after = edit.ids.get(value) ?? value;
        else if (atom.kind !== 'literal' && edit.ids.has(value)) invalid = true;
      } else if (atom.kind === 'literal' && statement.kind !== 'assign') {
        const parts = value.split(edit.needle);
        const count = parts.length - 1;
        if (
          value.length +
            count * (edit.replacement.length - edit.needle.length) >
          4096
        ) {
          invalid = true;
          return quoted;
        }
        remaining -= count;
        after = parts.join(edit.replacement);
        if (count && (!after.trim() || after.includes('${'))) invalid = true;
      }
      size += after.length - value.length;
      if (size > 16_384) invalid = true;
      return quoted[0] + after + quoted[0];
    });
    if (invalid || atoms.length !== cursor) return null;
  }
  const next = lines.join('');
  return remaining === 0 && compileCodeWindowTextProgram(next).ok ? next : null;
}
