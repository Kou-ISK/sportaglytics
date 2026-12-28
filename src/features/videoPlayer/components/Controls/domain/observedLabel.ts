import {
  compileCodeWindowTextProgram,
  evaluateCodeWindowTextProgram,
  type ScriptButtonName,
} from '../../../../../shared/codeWindowScript/textProgram';
import { stateIndex } from '../../../../../shared/codeWindowScript/stateReferences';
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

// STATE can read a Toggle. A condition on a label is never enough to
// establish one: the independent activation observer must already have
// validated the control, its ID, palette and state transitions.
export function observedLabelReader(
  layout: CodeWindowLayout,
  switches: ReadonlyMap<string, string> | undefined,
  active: ReadonlySet<string>,
) {
  if (!switches?.size) return;
  const index = stateIndex(layout.buttons).id;
  const rows: ScriptButtonName[] = [];
  for (const b of layout.buttons) {
    const key = b.scriptIdentifier;
    if (!switches.has(b.id)) continue;
    if (!key || index.get(key) !== b || b.type !== 'native') return;
    rows.push({
      name: b.name,
      identifier: key,
      native: true,
      idRecording: active.has(b.id),
    });
  }
  if (rows.length !== switches.size) return;

  return (source: string) => {
    const parsed = compileCodeWindowTextProgram(source, 'native');
    if (!parsed.ok || !parsed.value.length) return;
    // Accept a table of literal value/group choices. No implicit ordering,
    // computed targets, negative-only writes or mixed sources for a pair.
    const selectors = new Map<string, Set<string>>();
    for (const row of parsed.value) {
      const when = row.when;
      if (
        !when ||
        when.branch !== undefined ||
        when.terms.length !== 1 ||
        (row.kind !== 'renameGroup' && row.kind !== 'rename') ||
        (row.kind === 'rename' && row.pairedColor) ||
        row.value.length !== 1 ||
        row.value[0].kind !== 'literal' ||
        !row.value[0].value.trim() ||
        row.value[0].value.length > 1024
      )
        return;
      const term = when.terms[0];
      if (term.by !== 'id' || !term.recording) return;
      const target = index.get(term.key);
      if (!target || !switches.has(target.id)) return;
      const fields = selectors.get(target.id) ?? new Set<string>();
      if (fields.has(row.kind)) return;
      fields.add(row.kind);
      selectors.set(target.id, fields);
    }
    const outputs = new Set(
      [...selectors.values()].map((fields) => [...fields].sort().join(',')),
    );
    if (outputs.size !== 1) return;
    const result = evaluateCodeWindowTextProgram(
      parsed.value,
      rows,
      undefined,
      true,
    );
    if (result.ok && result.value.stateDependent) return result.value;
  };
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
