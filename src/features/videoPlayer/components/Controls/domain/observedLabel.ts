import {
  compileCodeWindowTextProgram,
  evaluateCodeWindowTextProgram,
  type ScriptButtonName,
  type ScriptTextEffects,
} from '../../../../../shared/codeWindowScript/textProgram';
import {
  readStateDisplay,
  stateIndex,
} from '../../../../../shared/codeWindowScript/stateReferences';
import { recordingPolicy } from './recordingGuards';
import { literalSurfaces } from './archivedReportControls';
import { isLiteralArchive, reportWindowFields } from './countBindings';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';

// Both canvases receive the owner's sessions. A last-only recipient stays
// blocked even when the later recording has already ended.
export type LabelSessions = Readonly<
  Record<
    string,
    {
      startTime: number;
      source?: { buttonId: string };
      labelGate?: 'last' | 'blocked';
    }
  >
>;

export function hasObservedRecipient(
  layout: CodeWindowLayout,
  active: ReadonlySet<string>,
  sessions?: LabelSessions,
) {
  const live =
    sessions &&
    new Set(
      Object.values(sessions).flatMap((r) =>
        r.source && r.labelGate !== 'blocked' ? [r.source.buttonId] : [],
      ),
    );
  return layout.buttons.some(
    (b) =>
      b.nativeOrigin?.role === 'code' &&
      active.has(b.id) &&
      recordingPolicy(b.nativeOrigin).labelGate !== 'blocked' &&
      (!live || live.has(b.id)),
  );
}

// STATE may read only verified, immutable exclusive Codes or switches
// independently witnessed by a complete passive observer. No label or
// display program can establish either role, or make its own inputs active.
export function observedStateReader(
  layout: CodeWindowLayout,
  switches: ReadonlyMap<string, string> | undefined,
  exclusive: ReadonlySet<string> | undefined,
  active: ReadonlySet<string>,
) {
  if (!switches?.size && !exclusive?.size) return;
  const index = stateIndex(layout.buttons);
  const rows: ScriptButtonName[] = [];
  const states = new Map<string, boolean>();
  const titles = new Set<string>();
  const toggles = new Set<string>();
  for (const b of layout.buttons) {
    const code = exclusive?.has(b.id);
    if (!code && !switches?.has(b.id)) continue;
    const key = b.scriptIdentifier;
    if (!key || index.id.get(key) !== b || b.type !== 'native') continue;
    states.set(key, active.has(b.id));
    if (!code) toggles.add(key);
    if (
      code &&
      !b.scriptSource &&
      index.name.get(b.name) === b &&
      b.name.length <= 1024
    )
      titles.add(key);
    rows.push({
      name: b.name,
      identifier: key,
      native: true,
      idRecording: active.has(b.id),
    });
  }
  if (!rows.length) return;

  function display(source: string) {
    const show = readStateDisplay(source);
    if (!show || show.by !== 'id' || !states.has(show.key)) return;
    return states.get(show.key) ? '1' : '0';
  }

  function label(source: string): ScriptTextEffects | undefined {
    const parsed = compileCodeWindowTextProgram(source, 'native');
    if (!parsed.ok || !parsed.value.length) return;
    const selectors = new Map<string, Set<string>>();
    for (const row of parsed.value) {
      const when = row.when;
      if (
        !when ||
        when.branch !== undefined ||
        !when.terms.length ||
        when.terms.some(
          (t) => t.by !== 'id' || !t.recording || !states.has(t.key),
        )
      )
        return;
      // A presentation guard is not a writer. Retain its inactive opacity
      // without granting a key to a label whose selection is still empty.
      if (row.kind === 'opacity') continue;
      // Every path to a text write must require a positive, separately
      // witnessed Toggle. A visual condition cannot authorize a write.
      // Keep Code-only paths in the original direct evaluator.
      const witnesses = when.terms.map((t) => toggles.has(t.key));
      const required = when.paths
        ? when.paths.every((path) =>
            path.some((i) => i > 0 && witnesses[i - 1]),
          )
        : when.operator === 'or'
          ? witnesses.every(Boolean)
          : witnesses.some(Boolean);
      if (!required) return;
      if (
        (row.kind !== 'renameGroup' && row.kind !== 'rename') ||
        (row.kind === 'rename' && row.pairedColor) ||
        !row.value.length ||
        row.value.some((atom) =>
          atom.kind === 'literal'
            ? !atom.value || atom.value.length > 1024
            : atom.kind !== 'button-name' || !titles.has(atom.id),
        ) ||
        !row.value.some((atom) => atom.kind !== 'literal' || atom.value.trim())
      )
        return;
      // A value and a group must be written under exactly the same
      // guard. Never splice together outputs from independent conditions.
      const key = JSON.stringify([
        when.terms.map((t) => t.key),
        when.operator,
        when.paths,
      ]);
      const fields = selectors.get(key) ?? new Set<string>();
      if (fields.has(row.kind)) return;
      fields.add(row.kind);
      selectors.set(key, fields);
    }
    if (
      new Set(
        [...selectors.values()].map((fields) => [...fields].sort().join(',')),
      ).size !== 1
    )
      return;
    const result = evaluateCodeWindowTextProgram(
      parsed.value,
      rows,
      undefined,
      true,
    );
    if (result.ok && result.value.stateDependent) return result.value;
  }
  return { display, label };
}

// This path is reached only with a verified exclusive graph or a separately
// witnessed switch. Unknown window fields never opt a document into it.
// The target must independently pass projectNativeRecordingButton as a
// native unlinked label. This does not change the whole-document scope.
export function literalObservedLabels(layout: CodeWindowLayout) {
  const d = layout.nativeDraft;
  if (!d || !isLiteralArchive(layout) || !reportWindowFields(d)) return;
  const checked = literalSurfaces(layout);
  if (!checked) return;
  return (b: CodeWindowButton) => {
    const o = b.nativeOrigin;
    return (
      b.type === 'native' &&
      o?.role === 'label' &&
      o.scriptRegularExpression === false &&
      o.actionTypeRaw === 0 &&
      o.chartRaw !== 'unreadable' &&
      checked.labels.has(o.ref) &&
      checked.scripts.has(o.ref) &&
      !b.hotkey &&
      !b.copiedRecordingKey &&
      !b.copiedShortcutEvent
    );
  };
}
