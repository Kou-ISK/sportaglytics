import { linesOf } from './instanceCount';
import { compileCodeWindowTextProgram } from './textProgram';

export type SwitchCaption = {
  on: number;
  off: number;
  choices: { ids: string[]; name: string }[];
  show: boolean;
  labels: string;
};

// Change Dynamic Button Name: opacity, blank temporary, conditional title(s),
// RENAME, optional SHOW, then a separate set of tracked writes. The title is
// never a script, a lookup key, or permission to press an archived control.
export function switchCaption(source: string): SwitchCaption | undefined {
  const lines = linesOf(source);
  if (!lines.length || lines.some((l) => l.startsWith('//'))) return;
  const rename = lines.findIndex((l) => /^rename\s/i.test(l));
  if (rename < 3 || rename > 10) return;
  const show = /^show\s/i.test(lines[rename + 1] ?? '');
  const end = rename + (show ? 2 : 1);
  const prefix = compileCodeWindowTextProgram(
    lines.slice(0, end).join('\n'),
    'native',
  );
  if (!prefix.ok || prefix.value.length !== end) return;
  const [opacity, init] = prefix.value;
  if (
    opacity.kind !== 'opacity' ||
    !opacity.when ||
    opacity.when.paths ||
    opacity.when.operator === 'and' ||
    init.kind !== 'assign' ||
    init.when ||
    init.value.length !== 1 ||
    init.value[0].kind !== 'literal' ||
    init.value[0].value !== ''
  )
    return;
  const inputs = opacity.when.terms;
  if (inputs.length > 8 || inputs.some((t) => t.by !== 'id' || !t.recording))
    return;
  const pending = new Set(inputs.map((t) => t.key));
  const choices: SwitchCaption['choices'] = [];
  for (const s of prefix.value.slice(2, rename)) {
    if (
      s.kind !== 'assign' ||
      s.name !== init.name ||
      !s.when ||
      s.when.paths ||
      s.when.operator === 'and' ||
      s.when.branch !== undefined ||
      s.value.length !== 1 ||
      s.value[0].kind !== 'literal'
    )
      return;
    const name = s.value[0].value;
    if (
      !name ||
      name.trim() !== name ||
      name.length > 4096 ||
      /[\\\x00-\x1f]/.test(name)
    )
      return;
    const ids: string[] = [];
    for (const t of s.when.terms) {
      if (t.by !== 'id' || !t.recording || !pending.delete(t.key)) return;
      ids.push(t.key);
    }
    choices.push({ ids, name });
  }
  if (pending.size) return;
  for (const [i, s] of prefix.value.slice(rename).entries()) {
    if (
      s.kind !== (i ? 'show' : 'rename') ||
      s.when ||
      s.value.length !== 1 ||
      s.value[0].kind !== 'variable' ||
      s.value[0].name !== init.name
    )
      return;
  }
  const suffix = lines.slice(end);
  // Disallow a second definition of the display variable in the writer.
  for (const line of suffix) {
    const variable = /^\$([a-z_]\w*)\s*=\s*(?:"[^"]+"|'[^']+')$/i.exec(line);
    if (
      variable
        ? variable[1].toUpperCase() === init.name.toUpperCase()
        : !/^if\s*\(/i.test(line) || !/,\s*add\s+label\s/i.test(line)
    )
      return;
  }
  if (!suffix.length) return;
  return {
    on: opacity.yes,
    off: opacity.no,
    choices,
    show,
    labels: suffix.join('\n'),
  };
}
