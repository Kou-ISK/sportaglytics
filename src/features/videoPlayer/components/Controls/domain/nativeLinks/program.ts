import type {
  CodeWindowButton as Button,
  CodeWindowLayout,
} from '../../../../../../types/settings/coreTypes';
import {
  fields,
  colorCommand,
} from '../../../../../../shared/codeWindowScript/commandFields';
import {
  isReservedVariable,
  readStateDeclaration,
  readStateDisplay,
  exclusiveWrites,
  type StateReference,
  stateIndex,
} from '../../../../../../shared/codeWindowScript/stateReferences';
import {
  readStateGroup,
  matchesStatePaths,
} from '../../../../../../shared/codeWindowScript/stateGroups';
import { opaquePaletteColor } from '../../../../../../shared/codeWindowScript/textProgram';
import { staticStoredTitle } from '../nativeProgram';
import { bindNativeStoredData } from '../nativeStoredData';
import { projectNativeRecordingButton } from '../nativeRecordingButton';

import type { ButtonPresentation } from '../../../../../../shared/codeWindowScript/buttonPresentation';

type Paint = ButtonPresentation & { name?: string; group?: string };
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
  const match =
    /^PUSH\s+BUTTON\s+UP\s+WITH\s+DELAY\s+((?:0|[1-9]\d{0,4})(?:\.\d{1,6})?)$/i.exec(
      lines[0],
    );
  if (match && Number(match[1]) > 0 && Number(match[1]) <= 86400)
    return Number(match[1]);
}
export function compileEffects(layout: CodeWindowLayout, linked: Set<number>) {
  const index = stateIndex(layout.buttons);
  const stable = staticStoredTitle(layout);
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
      exit?: Rule['test'];
      states: Set<string>;
      paletteSources: Set<string>;
      numericDisplay: boolean;
      requiresName: boolean;
      requiresGroup: boolean;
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
    let numericDisplay = false;
    let readsSelfTitle = false;
    let exit: Rule['test'] | undefined;
    let requiresName = false,
      requiresGroup = false;
    const aliases = new Map<string, StateReference>();
    const used = new Set<string>();
    const declared = new Set<string>();
    const blank = new Set<string>();
    // A temporary has exactly one complete, two-sided definition. Carry
    // the two already parsed values and their guard, never script text.
    const choices = new Map<
      string,
      {
        test: Rule['test'];
        yes: string;
        no: string;
        used: boolean;
      }
    >();
    const bound = new Set<'name' | 'group'>();
    // New display slots must have disjoint writers in *all* snapshots.
    // Neither the order of commands nor a currently idle branch breaks ties.
    const reserve = exclusiveWrites<keyof Paint, string>();
    let pathBudget = 128;
    function checkPaint(paint: Paint, required?: Map<string, boolean>) {
      return (['output', 'outputColor', 'titleColor'] as const).every(
        (key) => !(key in paint) || reserve(key, required),
      );
    }
    function code(term: StateReference) {
      const ref = index[term.by].get(term.key);
      if (
        !ref ||
        ref === b ||
        ref.nativeOrigin?.role !== 'code' ||
        !bases.has(ref.id) ||
        (term.by === 'name' && (!stable(ref) || ref.scriptSource?.trim())) ||
        (ref.scriptIdentifier && index.id.get(ref.scriptIdentifier) !== ref)
      )
        return;
      states.add(ref.id);
      return ref.id;
    }
    function value(expr: string) {
      let s = expr.trim(),
        result = '',
        n = 0;
      while (s) {
        const identifier = /^CODE[ \t]+ID[ \t]+(?:"([^"\\\x00-\x1f]+)"|'([^'\\\x00-\x1f]+)')\s*/i.exec(s);
        const variable = /^\$([A-Za-z_]\w*)\s*/.exec(s);
        const part =
          identifier ?? variable ??
          /^(?:BUTTON\s+NAME\s+#?|#)?(?:"([^"\x00-\x1f\\]*)"|'([^'\x00-\x1f\\]*)')\s*/i.exec(
            s,
          );
        if (!part || ++n > 16) return;
        const text = part[1] ?? part[2];
        if (identifier) {
          const target = index.name.get(text);
          const id = target?.scriptIdentifier;
          if (!target || !id?.trim() || /[\\\x00-\x1f]/.test(id) ||
              !code({by: 'name', key: text})) return;
          result += id;
        } else if (variable) {
          const v =
            /^this_button$/i.test(text)
              ? b.nativeOrigin?.role === 'code' && stable(b) ? b.name : undefined
              : /^button_id$/i.test(text)
              ? b.scriptIdentifier && index.id.get(b.scriptIdentifier) === b
                ? b.scriptIdentifier
                : undefined
              : vars.get(text);
          if (/^this_button$/i.test(text)) readsSelfTitle = true;
          if (!v || /[\\\x00-\x1f]/.test(v)) return;
          result += v;
        } else if (part[0][0] !== '"' && part[0][0] !== "'") {
          const ref = index.id.get(text);
          if (
            !ref ||
            !stable(ref) ||
            !text.trim() ||
            !ref.name.trim() ||
            ref.name.length > 4096 ||
            /[\\\x00-\x1f]/.test(ref.name)
          )
            return;
          if (!stored?.(ref)) {
            // A linked Code may supply its static title only when that
            // Code also resolves in this same, validated document.
            if (
              !ref.nativeOrigin ||
              !linked.has(ref.nativeOrigin.ref) ||
              ref.nativeOrigin?.role !== 'code' ||
              ref.scriptSource?.trim() ||
              !bases.has(ref.id)
            )
              return;
            states.add(ref.id);
          }
          result += ref.name;
        } else result += text;
        if (result.length > 4096) return;
        s = s.slice(part[0].length);
        if (!s) break;
        if (!s.startsWith('+')) return;
        s = s.slice(1).trimStart();
        if (!s) return;
      }
      if (
        result.trim() &&
        result.length <= 4096 &&
        !Object.prototype.hasOwnProperty.call(Object.prototype, result) &&
        result !== 'prototype'
      )
        return result;
    }
    function command(s: string): Paint | undefined {
      const show = /^SHOW[ \t]+(.+)$/i.exec(s);
      if (show) {
        const output = value(show[1]);
        return output ? { output } : undefined;
      }
      const rename = /^RENAME\s+(?:(GROUP)\s+)?(.+)$/i.exec(s);
      if (rename) {
        const key = /^\$(\w+)$/.exec(rename[2]);
        const name = key && !isReservedVariable(key[1]) ? vars.get(key[1]) : value(rename[2]);
        if (!name) return;
        if (rename[1]) {
          if (b.nativeOrigin?.role !== 'label' || bound.has('group')) return;
          requiresGroup = true;
          return { group: name };
        }
        if (bound.has('name')) return;
        requiresName = true;
        return { name };
      }
      const move = /^MOVE\s+BUTTON\s+(FRONT|BACK)$/i.exec(s);
      if (move)
        return { layer: move[1].toUpperCase() === 'FRONT' ? 'front' : 'back' };
      const opacity = /^BUTTON\s+OPACITY\s+(\d{1,3})$/i.exec(s);
      if (opacity && Number(opacity[1]) <= 100)
        return { opacity: Number(opacity[1]) / 100 };
      const c = colorCommand(s);
      if (c) return { [c.key]: c.value };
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
    const assignment = /^\$([A-Za-z_]\w*)\s*=\s*(.+)$/;
    for (const line of lines) {
      const decl = assignment.exec(line);
      if (decl) {
        const key = decl[1].toLowerCase();
        if (
          rules.length || exit ||
          choices.size ||
          declared.has(key) ||
          isReservedVariable(key)
        )
          return;
        declared.add(key);
        const alias = readStateDeclaration(line);
        if (alias) {
          aliases.set(alias.variable, alias.reference);
          continue;
        }
        if (/^(?:""|'')$/.test(decl[2])) {
          blank.add(decl[1]);
          continue;
        }
        const v = value(decl[2]);
        if (!v) return;
        vars.set(decl[1], v);
        continue;
      }
      const conditional = /^IF\s*\((.+)\)$/i.exec(line);
      if (!conditional) {
        const read =
          /^(SHOW|RENAME)(?:[ \t]+(GROUP))?[ \t]+\$([A-Za-z_]\w*)$/i.exec(line);
        const choice = read && choices.get(read[3]);
        if (read && choice) {
          const show = read[1].toUpperCase() === 'SHOW';
          const slot = show ? 'output' : read[2] ? 'group' : 'name';
          if (slot === 'output') {
            if (read[2] || !reserve(slot)) return;
          } else {
            if (slot === 'group') {
              if (b.nativeOrigin?.role !== 'label' || requiresGroup) return;
              requiresGroup = true;
            } else {
              if (requiresName) return;
              requiresName = true;
            }
            bound.add(slot);
          }
          choice.used = true;
          rules.push({
            test: choice.test,
            yes: { [slot]: choice.yes },
            no: { [slot]: choice.no },
          });
          continue;
        }
        const name = /^SHOW[ \t]+\$([A-Za-z_]\w*)$/i.exec(line)?.[1];
        const alias = name && aliases.get(name);
        const signal = alias || readStateDisplay(line);
        if (signal) {
          const id = code(signal);
          if (!id || !reserve('output')) return;
          numericDisplay = true;
          if (alias && name) used.add(name);
          rules.push({
            test: (active) => active.has(id),
            yes: { output: '1' },
            no: { output: '0' },
          });
          continue;
        }
        const yes = command(line);
        if (!yes || !checkPaint(yes)) return;
        rules.push({ test: () => true, yes });
        continue;
      }
      const parts = fields(conditional[1]);
      if (!parts) return;
      const group = readStateGroup(parts[0] + ',', aliases, true, undefined, true);
      if (!group || group.rest) return;
      for (const variable of group.variables) used.add(variable);
      const ids = new Set<string>();
      for (const term of group.terms) {
        const id = code(term);
        if (!id || ids.has(id)) return;
        ids.add(id);
      }
      const inputs = [...ids];
      const test: Rule['test'] = (active) =>
        matchesStatePaths(
          group.yes,
          inputs.map((id, i) => active.has(id) === group.terms[i].recording),
        );
      if (/^exit$/i.test(parts[1])) {
        // Only a leading, single guard on a presentation. The result of
        // cancelling a rename or rolling back an earlier write is unknown.
        if (exit || parts.length !== 2 || rules.length || choices.size) return;
        exit = test;
        continue;
      }
      const first = assignment.exec(parts[1]);
      if (first) {
        const other = parts[2] && assignment.exec(parts[2]);
        if (
          rules.length ||
          !other ||
          first[1] !== other[1] ||
          !blank.delete(first[1])
        )
          return;
        const yes = value(first[2]),
          no = value(other[2]);
        if (!yes || !no) return;
        choices.set(first[1], { test, yes, no, used: false });
        continue;
      }
      const yes = command(parts[1]),
        no = parts[2] ? command(parts[2]) : undefined;
      if (!yes || (parts[2] && !no)) return;
      // Check the disjoint alternatives from readStateGroup separately.
      // A or B has no common fact, but cannot collide with !A and !B.
      const checkPaths = (paint: Paint, paths: number[][]) => {
        if (
          !(
            'output' in paint ||
            'outputColor' in paint ||
            'titleColor' in paint
          )
        )
          return true;
        pathBudget -= paths.length;
        return (
          pathBudget >= 0 &&
          paths.every((path) => {
            const facts = new Map<string, boolean>();
            for (const bit of path) {
              const i = Math.abs(bit) - 1;
              facts.set(inputs[i], group.terms[i].recording === bit > 0);
            }
            return checkPaint(paint, facts);
          })
        );
      };
      // Each command writes one slot. A two-arm IF covering that slot
      // unconditionally is a single writer, even with a composite guard.
      if (no && Object.keys(yes)[0] === Object.keys(no)[0]) {
        if (!checkPaint(yes)) return;
      } else if (
        !checkPaths(yes, group.yes) ||
        (no && !checkPaths(no, group.no))
      )
        return;
      rules.push({ yes, no, test });
    }
    if (
      rules.length &&
      !(readsSelfTitle && requiresName) &&
      !(exit && (requiresName || requiresGroup)) &&
      aliases.size === used.size &&
      !blank.size &&
      [...choices.values()].every((choice) => choice.used)
    )
      programs.set(b.id, {
        states,
        rules,
        exit,
        paletteSources,
        numericDisplay,
        requiresName,
        requiresGroup,
      });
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
      if (p.exit?.(active)) return writes;
      for (const r of p.rules) {
        const selected = r.test(active) ? r.yes : r.no;
        if (!selected) continue;
        for (const k of Object.keys(selected) as (keyof Paint)[])
          if (k in writes && writes[k] !== selected[k]) return;
        Object.assign(writes, selected);
      }
      if (
        (writes.outputColor && writes.output === undefined) ||
        (p.requiresName && !writes.name) ||
        (p.requiresGroup && !writes.group)
      )
        return;
      return writes;
    },
  };
}
