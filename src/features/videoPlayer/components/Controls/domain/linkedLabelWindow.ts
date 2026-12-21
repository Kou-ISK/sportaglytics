import { compatibleLabelPair } from '../../../../../types/settings/linkedLabelPair';
import { projectSwitchLabels } from './linkedToggleLabels';
import type { OutputContext } from '../../../../../shared/codeWindowScript/outputPath';
import type {
  ActiveCodeGuard,
  ButtonCount,
} from '../../../../../types/ipc/codingPanelWindow';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { resolveScriptedLayout } from './scriptedLayout';

/** One open writer and one read-only label canvas per package. There is no
 * automatic path lookup, global name registry, or reverse dependency. */
export function projectLinkedLabels(
  writer: CodeWindowLayout,
  receiver: CodeWindowLayout,
  active: readonly string[],
  guards?: readonly ActiveCodeGuard[],
  totals?: readonly ButtonCount[],
): ReturnType<typeof resolveScriptedLayout> | undefined {
  if (
    !compatibleLabelPair(writer, receiver) ||
    !writer.name.trim() ||
    writer.name === receiver.name ||
    writer.name.trim() !== writer.name
  )
    return;
  if (!writer.nativeDraft) return projectSwitchLabels(writer, receiver, active);
  const counts = new Map<string, number>();
  for (const { buttonId, count } of totals ?? [])
    counts.set(buttonId, counts.has(buttonId) ? NaN : count);
  const owner: OutputContext = { name: writer.name, linked: new Set(), counts };
  resolveScriptedLayout(writer, true, active, guards, owner);
  if (!owner.snapshot) return;
  const reader: OutputContext = {
    name: receiver.name,
    source: owner.snapshot,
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
