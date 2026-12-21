import type { TextReader } from './buttonText';
import { readStateDeclaration, readStateTerm, type StateReference } from './stateReferences';
import type { ScriptResult } from './textProgram';

export interface ActivationLabel {
  readonly group: string;
  readonly name: string;
  readonly trackingId: string;
}

export type ActivationRule = {
  label: ActivationLabel;
  /** An independently validated manual Code in the same document. */
  requires?: { buttonId: string; identifier: string; byName?: true };
};
export type ActivationRules = readonly ActivationRule[];

const validText = (s: string): boolean =>
  !!s && s === s.trim() && s.length <= 4096 && !/[\\\x00-\x1f]/.test(s);

// Only the press of this Code can trigger writes. An AND term reads
// one other Code and cannot trigger a write itself, even on re-render.
function readGuard(
  text: string, identifier: string,
  aliases: ReadonlyMap<string, StateReference>, used: Set<string>, selfName?: string,
) {
  const start = /^if\s*\(\s*/i.exec(text);
  if (!start) return;
  const first = readStateTerm(text.slice(start[0].length), aliases);
  const self = (ref: StateReference) => ref.key === (ref.by === 'id' ? identifier : selfName);
  if (!first?.term.recording) return;
  if (first.variable) used.add(first.variable);
  if (first.operator === ',')
    return self(first.term) ? { rest: first.rest } : undefined;
  if (first.operator !== 'and') return;
  const last = readStateTerm(first.rest, aliases);
  if (!last || last.operator !== ',' || !last.term.recording) return;
  if (last.variable) used.add(last.variable);
  if (self(first.term) === self(last.term)) return;
  const other = self(first.term) ? last.term : first.term;
  if (other.by === 'id' && !/^[A-Za-z0-9]+$/.test(other.key)) return;
  return { other, rest: last.rest };
}

/** Compile a whole, bounded set of immutable label declarations and
 * guarded writes. No expression substitution or evaluation of other scripts. */
export function bindActivationLabels(
  source: string,
  identifier: string,
  controls: ReadonlyMap<string, string>,
  counts: ReadonlyMap<string, number>,
  readText?: TextReader,
  names?: {
    self?: string;
    controls: ReadonlyMap<string, string>;
    index: ReadonlyMap<string, unknown>;
  },
): ScriptResult<ActivationRules> | undefined {
  if (source.length > 16_384 || (identifier ? !/^[A-Za-z0-9]+$/.test(identifier) : !names?.self) ||
      !/\badd\s+label\b/i.test(source)) return;
  const lines = source.split(/\r\n?|\n/);
  if (lines.length > 128) return;
  const constants = new Map<string, string>();
  const aliases = new Map<string, StateReference>();
  const declared = new Set<string>();
  const used = new Set<string>();
  const rules: ActivationRule[] = [];
  for (const [index, raw] of lines.entries()) {
    const text = raw.trim();
    if (!text || text.startsWith('//')) continue;
    const binding = /^\$([a-z_][a-z0-9_]*)\s*=\s*(.+)$/i.exec(text);
    if (binding) {
      const [, variable, expr] = binding;
      const canonical = variable.toUpperCase();
      if (rules.length || declared.size >= 32 || canonical === 'THIS_BUTTON' ||
          declared.has(canonical)) return;
      declared.add(canonical);
      const state = readStateDeclaration(text);
      if (state) {
        aliases.set(variable, state.reference);
        continue;
      }
      const literal = /^(?:"([^"]+)"|'([^']+)')$/.exec(expr);
      let value = literal?.[1] ?? literal?.[2];
      if (value === undefined && readText) {
        const ref = /^(?:(button\s+name\s+(?:#\s*)?|#\s*)|(button\s+|@\s*))(?:"([^"]+)"|'([^']+)')$/i.exec(expr);
        if (!ref) return;
        const result = readText(ref[1] ? 'button-name' : 'button-output', ref[3] ?? ref[4], index + 1);
        if (!result.ok) return result;
        value = result.value;
      }
      if (!value || !validText(value)) return;
      constants.set(variable, value);
      continue;
    }
    const guard = readGuard(text, identifier, aliases, used, names?.self);
    if (!guard || rules.length >= 32) return;
    const write = /^add\s+label\s+(?:(?:"([^"]+)"|'([^']+)')\s*:\s*)?\$([a-z_][a-z0-9_]*)\s+with\s+id\s+(["'])([a-z0-9]+)\4\s*\)$/i
      .exec(guard.rest.trimStart());
    if (!write) return;
    const name = constants.get(write[3]);
    const group = write[1] ?? write[2];
    if (!name || (group !== undefined && !validText(group))) return;
    used.add(write[3]);
    const label = { group: group ?? '', name, trackingId: write[5] };
    // Competing writes in one activation need an order we cannot infer.
    if (rules.some(rule => rule.label.trackingId === label.trackingId)) return;
    if (!guard.other) {
      rules.push({ label });
      continue;
    }
    const { by, key: other } = guard.other;
    if (by === 'name') {
      const buttonId = names?.controls.get(other);
      if (!buttonId) return { ok: false, issue: {
        line: index + 1, identifier: other,
        code: !names?.index.has(other) ? 'missing-name' :
          names.index.get(other) === null ? 'ambiguous-name' : 'unavailable-name',
      } };
      rules.push({ label, requires: { buttonId, identifier: other, byName: true } });
      continue;
    }
    const buttonId = controls.get(other);
    const count = counts.get(other);
    if (!buttonId || count !== 1) {
      return { ok: false, issue: {
        line: index + 1, identifier: other,
        code: !count ? 'missing-id' : count > 1 ? 'ambiguous-id' : 'unsupported',
      } };
    }
    rules.push({ label, requires: { buttonId, identifier: other } });
  }
  if (!rules.length || used.size !== declared.size) return;
  return { ok: true, value: rules };
}
