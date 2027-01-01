import { nativeCanvas } from '../../../../../types/settings/workingCanvas';
import { reportWindowFields } from './countBindings';
import { literalSurfaces } from './archivedReportControls';
import { fixedCodeNames, staticStoredTitle } from './nativeProgram';
import { stateIndex } from '../../../../../shared/codeWindowScript/stateReferences';
import type { Direct } from './nativeLinks/direct';
import { compatibleLabelPair } from '../../../../../types/settings/linkedLabelPair';
import { localSignals, projectSwitchLabels } from './linkedToggleLabels';
import {
  readWindowValues,
  type WindowReferences,
} from '../../../../../shared/codeWindowScript/windowValues';
import type {
  OutputContext,
  OutputWindow,
} from '../../../../../shared/codeWindowScript/outputPath';
import type {
  ActiveCodeGuard,
  ButtonCount,
} from '../../../../../types/ipc/codingPanelWindow';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { resolveScriptedLayout } from './scriptedLayout';

// Supplied by the owner for this exact open layout. Never store a proof
// in STCW or infer one from a button number or the absence of links.
export type WriterBinding = Direct | { standalone: CodeWindowLayout };

function verifiedSource(writer: CodeWindowLayout, binding?: WriterBinding) {
  if (!binding || !('standalone' in binding) || binding.standalone !== writer ||
      writer.nativeDraft?.links.length !== 0) return;
  const source = nativeCanvas(writer);
  if (!source?.nativeDraft || !reportWindowFields(source.nativeDraft) ||
      !literalSurfaces(source)) return;
  return source;
}

export function writerSignals(
  writer: CodeWindowLayout,
  active: readonly string[],
  guards?: readonly ActiveCodeGuard[],
  totals?: readonly ButtonCount[],
  binding?: WriterBinding,
): OutputWindow | undefined {
  if (!writer.nativeDraft) return localSignals(writer, active);
  // A new local label group may share a title with an archived Code.
  // Cross-window lookups must see the same verified namespace as the
  // original program. They can never acquire a local signal this way.
  const direct = binding && 'session' in binding ? binding : undefined;
  const standalone = verifiedSource(writer, binding);
  const source = direct?.layout === writer && direct.session.localIds
    ? direct.session.layout : standalone ?? writer;
  const counts = new Map<string, number>();
  for (const { buttonId, count, durationOutput, labelRateBase } of totals ?? [])
    counts.set(buttonId, durationOutput !== undefined || labelRateBase !== undefined || counts.has(buttonId) ? NaN : count);
  const owner: OutputContext = { name: writer.name, linked: new Set(), counts };
  const projection = resolveScriptedLayout(source, true, active, guards, owner);
  const snapshot = owner.snapshot;
  if (snapshot && standalone) {
    // Older whole-program text readers need complete metadata. A verified
    // plain Code can independently provide its fixed identity and state.
    // Never forward output, an Action, a local extension or a computed name
    // through this path.
    const eligible = new Set(projection.layout?.buttons
      .filter(b => b.type === 'action' && !projection.unavailable.has(b.id))
      .map(b => b.id));
    const fixed = fixedCodeNames(source, b => eligible.has(b.id) && !b.scriptSource &&
      b.nativeOrigin?.actionTypeRaw === 0 && b.nativeOrigin.chartRaw !== 'unreadable' &&
      !b.hotkey && !b.copiedShortcutEvent && !b.copiedRecordingKey);
    const index = stateIndex(source.buttons);
    const held = new Set(active);
    return {
      ...snapshot,
      read(field, key) {
        const value = snapshot.read(field, key);
        if (value !== undefined || (field !== 'identifier' && field !== 'name' && field !== 'state'))
          return value;
        const pair = fixed(field === 'name' ? 'button-name' : 'code-id', key, 1);
        if (!pair.ok) return;
        if (field !== 'state') return pair.value;
        const code = index.name.get(key);
        return code ? (held.has(code.id) ? '1' : '0') : undefined;
      },
    };
  }
  if (!snapshot || !direct || direct.layout !== writer) return snapshot;
  // Only the recording owner supplies the verified document. A remote read
  // can observe a Code, never issue an edge or treat a bridge as a switch.
  const index = stateIndex(source.buttons);
  const stable = staticStoredTitle(source);
  const titles = fixedCodeNames(source, b => direct.controlled.has(b.id));
  const held = new Set(active);
  const resolve = direct.session.get([...active]);
  return {
    ...snapshot,
    read(field, key) {
      const button = field === 'output' || field === 'name'
        ? index.id.get(key) : index.name.get(key);
      if (!button || !direct.controlled.has(button.id)) return snapshot.read(field, key);
      const program = direct.session.programs.get(button.id);
      if ((button.scriptSource?.trim() && !direct.session.ownLabels.has(button.id) &&
           (!program || program.requiresName || program.requiresGroup)) ||
          !stable(button) || button.nativeOrigin?.role !== 'code' ||
          (button.scriptIdentifier && index.id.get(button.scriptIdentifier) !== button) ||
          direct.session.blockedInitiator(button.id)) return;
      const code = resolve(button.id);
      if (code?.kind !== 'code') return;
      // A title and an identifier are separate immutable signals. Require a
      // round trip through both namespaces, even for a one-way lookup.
      if (field === 'identifier' || field === 'name') {
        if (code.name !== button.name) return;
        const result = titles(field === 'name' ? 'button-name' : 'code-id', key, 1);
        return result.ok ? result.value : undefined;
      }
      // State bits and text outputs have different types. Never substitute
      // a numeric state display into a remote RENAME as a string.
      if (field === 'output' && direct.session.ownLabels.has(button.id))
        return held.has(button.id) ? direct.session.ownLabels.get(button.id)?.feedback?.output : undefined;
      if (field !== 'state')
        return program && !program.numericDisplay ? code.display?.output : undefined;
      return held.has(button.id) ? '1' : '0';
    },
  };
}

/** Resolve both open scopes from scalar signals. The receiving label
 * always belongs to its opener, never to the referenced writer. */
export function projectLinkedLabels(
  writer: CodeWindowLayout,
  receiver: CodeWindowLayout,
  active: readonly string[],
  guards?: readonly ActiveCodeGuard[],
  totals?: readonly ButtonCount[],
  reference?: WindowReferences,
  binding?: WriterBinding,
): ReturnType<typeof resolveScriptedLayout> | undefined {
  if (
    !compatibleLabelPair(writer, receiver) ||
    reference?.name === writer.name ||
    reference?.name === receiver.name ||
    !writer.name.trim() ||
    writer.name === receiver.name ||
    writer.name.trim() !== writer.name
  )
    return;
  const source = writerSignals(writer, active, guards, totals, binding);
  if (!source) return;
  if (reference) {
    const peers = [reference, ...(reference.additional ?? [])];
    if (peers.some(p => p.name === writer.name || p.name === receiver.name)) return;
    source.peers = peers.map(readWindowValues);
  }
  if (!writer.nativeDraft) return projectSwitchLabels(source, receiver);

  const reader: OutputContext = {
    name: receiver.name,
    source,
    linked: new Set(),
  };
  const view = resolveScriptedLayout(receiver, true, [], [], reader);
  if (!view.layout) return;
  const unavailable = new Set(view.unavailable);
  const nativeIssues = new Map(view.nativeIssues);
  for (const button of view.layout.buttons) {
    const status = view.statuses.get(button.id);
    if (
      reader.linked.has(button.id) &&
      status?.status === 'resolved' &&
      button.type === 'label' &&
      (status.effects.rename || status.effects.renameGroup) &&
      button.labelValue
    )
      continue;
    unavailable.add(button.id);
    if (!view.unavailable.has(button.id) && !view.output.has(button.id))
      nativeIssues.set(
        button.id,
        'この窓では参照元の値で改名したラベルだけを記録できます。',
      );
  }
  return { ...view, unavailable, nativeIssues };
}
