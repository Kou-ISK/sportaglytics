import type {
  CodeWindowButton as Button,
  CodeWindowLayout,
} from '../../../../../../types/settings/coreTypes';
import {
  fields,
  colorCommand,
} from '../../../../../../shared/codeWindowScript/commandFields';
import {
  readStateTerm,
  stateIndex,
} from '../../../../../../shared/codeWindowScript/stateReferences';
import { opaquePaletteColor } from '../../../../../../shared/codeWindowScript/textProgram';
import { bindNativeStoredData } from '../nativeStoredData';
import { projectNativeRecordingButton } from '../nativeRecordingButton';

type Paint = {
  name?: string;
  color?: string;
  layer?: 'front' | 'back';
  opacity?: number;
};
type Rule = { test: (active: Set<string>) => boolean; yes: Paint; no?: Paint };
function statements(b: Button) {
  const src = b.scriptSource ?? '';
  if (src.length > 16384 || src.split(/\r\n?|\n/).length > 128) return;
  return src
    .split(/\r\n?|\n/)
    .map((x) => x.trim())
    .filter((x) => x && !x.startsWith('//'));
}
export function delay(b: Button) {
  const o = b.nativeOrigin;
  if (
    o?.kind !== 3 ||
    o.actionTypeRaw !== 1 ||
    o.role !== 'unsupported' ||
    o.shortcut ||
    o.sourceTiming?.lagEnabled ||
    o.sourceTiming?.customLeadEnabled
  )
    return;
  const lines = statements(b);
  if (lines?.length !== 1) return;
  const match = /^PUSH\s+BUTTON\s+UP\s+WITH\s+DELAY\s+((?:0|[1-9]\d{0,4})(?:\.\d{1,6})?)$/i.exec(
    lines[0],
  );
  if (match && Number(match[1]) > 0 && Number(match[1]) <= 86400) return Number(match[1]);
}
export function compileEffects(layout: CodeWindowLayout, linked: Set<number>) {
  const index = stateIndex(layout.buttons);
  const stored = bindNativeStoredData(
    layout,
    (x) => linked.has(x.nativeOrigin!.ref),
    new Set(),
    () => undefined,
  );
  const programs = new Map<
    string,
    {
      rules: Rule[];
      states: Set<string>;
      paletteSources: Set<string>;
      requiresName: boolean;
    }
  >();
  const bases = new Map<string, Button>();
  for (const b of layout.buttons) {
    if (b.nativeOrigin?.actionTypeRaw !== 0) continue;
    const base = projectNativeRecordingButton(
      b,
      new Set(),
      false,
      layout.nativeDraft,
    );
    if (typeof base !== 'string') bases.set(b.id, base);
  }
  function compile(b: Button) {
    const lines = statements(b);
    if (!lines?.length || lines.length > 48) return;
    const paletteSources = new Set<string>();
    const vars = new Map<string, string>(),
      states = new Set<string>(),
      rules: Rule[] = [];
    let requiresName = false;
    function value(expr: string) {
      let s = expr.trim(),
        result = '',
        n = 0;
      while (s) {
        const part =
          /^(?:(?:BUTTON\s+NAME\s+)?#"([^"\x00-\x1f\\]+)"|"([^"\x00-\x1f\\]*)")\s*/i.exec(
            s,
          );
        if (!part || ++n > 16) return;
        if (part[1]) {
          const ref = index.id.get(part[1]);
          if (!ref || !stored?.(ref)) return;
          result += ref.name;
        } else result += part[2];
        s = s.slice(part[0].length);
        if (!s) break;
        if (!s.startsWith('+')) return;
        s = s.slice(1).trimStart();
        if (!s) return;
      }
      if (result.trim() && result.length <= 4096) return result;
    }
    function command(s: string): Paint | undefined {
      const rename = /^RENAME\s+\$(\w+)$/i.exec(s);
      if (rename) {
        const name = vars.get(rename[1]);
        requiresName = true;
        if (name) return { name };
        return;
      }
      const move = /^MOVE\s+BUTTON\s+(FRONT|BACK)$/i.exec(s);
      if (move)
        return { layer: move[1].toUpperCase() === 'FRONT' ? 'front' : 'back' };
      const opacity = /^BUTTON\s+OPACITY\s+(\d{1,3})$/i.exec(s);
      if (opacity && Number(opacity[1]) <= 100)
        return { opacity: Number(opacity[1]) / 100 };
      const c = colorCommand(s);
      if (c?.key === 'color') return { color: c.value };
      const swatch = /^BUTTON\s+COLOR\s+#"([^"\\]+)"$/i.exec(s);
      if (swatch) {
        const t = index.id.get(swatch[1]);
        if (!t || t === b) return;
        const a = t.nativeOrigin?.appearance;
        // A title-only program cannot change its stored fill.
        const script = statements(t);
        if (
          !script ||
          script.some(
            (x) => !/^RENAME\s+\$\w+$/i.test(x) && !/^\$\w+\s*=/.test(x),
          ) ||
          (a?.opacity ?? 1) !== 1
        )
          return;
        if (script.length) {
          if (!bases.has(t.id)) return;
          paletteSources.add(t.id);
        }
        const color = opaquePaletteColor(a?.fill);
        if (color) return { color };
      }
    }
    for (const line of lines) {
      const decl = /^\$([A-Za-z_]\w*)\s*=\s*(.+)$/.exec(line);
      if (decl) {
        if (
          rules.length ||
          [...vars.keys()].some(
            (k) => k.toLowerCase() === decl[1].toLowerCase(),
          )
        )
          return;
        const v = value(decl[2]);
        if (!v) return;
        vars.set(decl[1], v);
        continue;
      }
      const conditional = /^IF\s*\((.+)\)$/i.exec(line);
      if (!conditional) {
        const yes = command(line);
        if (!yes) return;
        rules.push({ test: () => true, yes });
        continue;
      }
      const parts = fields(conditional[1]);
      if (!parts) return;
      const yes = command(parts[1]),
        no = parts[2] ? command(parts[2]) : undefined;
      if (!yes || (parts[2] && !no)) return;
      let rest = parts[0] + ',',
        mode: string | undefined;
      const conditions: { id: string; down: boolean }[] = [];
      for (;;) {
        const term = readStateTerm(rest, new Map(), undefined, true);
        if (!term || term.term.by !== 'id' || conditions.length >= 32) return;
        const ref = index.id.get(term.term.key);
        if (!ref || ref.nativeOrigin?.role !== 'code' || !bases.has(ref.id))
          return;
        states.add(ref.id);
        conditions.push({ id: ref.id, down: term.term.recording });
        if (term.operator === ',') {
          if (term.rest) return;
          break;
        }
        if (mode && mode !== term.operator) return;
        mode = term.operator;
        rest = term.rest;
      }
      rules.push({
        yes,
        no,
        test(active) {
          const matches = (x: (typeof conditions)[number]) =>
            active.has(x.id) === x.down;
          return mode === 'or'
            ? conditions.some(matches)
            : conditions.every(matches);
        },
      });
    }
    if (rules.length)
      programs.set(b.id, { states, rules, paletteSources, requiresName });
  }
  for (const b of layout.buttons) if (bases.has(b.id)) compile(b);
  // Only programs that were completely parsed and unconditionally
  // write a name can provide the background beneath a rendered image.
  for (const [id, p] of programs)
    for (const ref of p.paletteSources) {
      const q = programs.get(ref);
      if (!q || q.states.size || q.rules.length !== 1 || !q.rules[0].yes.name)
        programs.delete(id);
    }
  return {
    programs,
    bases,
    read(id: string, active: Set<string>, known: (id: string) => boolean) {
      const p = programs.get(id);
      if (!p || [...p.states].some((x) => !known(x))) return;
      const writes: Paint = {};
      for (const r of p.rules) {
        const selected = r.test(active) ? r.yes : r.no;
        if (!selected) continue;
        for (const k of Object.keys(selected) as (keyof Paint)[])
          if (k in writes && writes[k] !== selected[k]) return;
        Object.assign(writes, selected);
      }
      if (p.requiresName && !writes.name) return;
      return writes;
    },
  };
}
