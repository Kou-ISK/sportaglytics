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

export function writerSignals(
  writer: CodeWindowLayout,
  active: readonly string[],
  guards?: readonly ActiveCodeGuard[],
  totals?: readonly ButtonCount[],
): OutputWindow | undefined {
  if (!writer.nativeDraft) return localSignals(writer, active);
  const counts = new Map<string, number>();
  for (const { buttonId, count, durationOutput, labelRateBase } of totals ?? [])
    counts.set(buttonId, durationOutput !== undefined || labelRateBase !== undefined || counts.has(buttonId) ? NaN : count);
  const owner: OutputContext = { name: writer.name, linked: new Set(), counts };
  resolveScriptedLayout(writer, true, active, guards, owner);
  return owner.snapshot;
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
  const source = writerSignals(writer, active, guards, totals);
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
