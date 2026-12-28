import {
  bindActivationLabels,
  type ActivationLabel,
} from '../../../../../../shared/codeWindowScript/activationLabel';
import { stateIndex } from '../../../../../../shared/codeWindowScript/stateReferences';
import type { CodeWindowLayout } from '../../../../../../types/settings/coreTypes';
import { validWorkingShortcut } from '../../../../../../types/settings/workingShortcut';
import { literalRecordingProgram, staticStoredTitle } from '../nativeProgram';
import { projectNativeRecordingButton } from '../nativeRecordingButton';
import { reportWindowFields } from '../countBindings';

import { opaquePaletteColor } from '../../../../../../shared/codeWindowScript/textProgram';
import { bindNativeStoredData } from '../nativeStoredData';

type Writer = {
  labels: readonly ActivationLabel[];
  feedback?: { color?: string; output?: string };
};
export type OwnLabels = ReadonlyMap<string, Writer>;

// An activation write normally targets all active Codes. Only a complete
// exclusive group proves that its newly started row is the sole recipient.
// Validate the whole group before granting any of these writers.
export function exclusiveLabels(
  layout: CodeWindowLayout,
  edges: readonly { from: string; to: string; kind: string }[],
): OwnLabels | undefined {
  const draft = layout.nativeDraft;
  if (
    !draft ||
    draft.archiveProfile?.payload !== 'raw' ||
    draft.archiveProfile.documentVersion !== '1.0.1' ||
    layout.buttonLinks?.length ||
    layout.splitByTeam ||
    !literalRecordingProgram(layout) ||
    !reportWindowFields(draft) ||
    draft.omittedButtonFields.includes('m_hotkey') ||
    !edges.length ||
    edges.length !== draft.links.length
  )
    return;
  const codes = layout.buttons.filter((b) => b.nativeOrigin?.role === 'code');
  if (
    edges.length !== (codes.length * (codes.length - 1)) / 2 ||
    !codes.some((b) => b.scriptSource?.trim())
  )
    return;
  const ids = new Set(codes.map((b) => b.id));
  const pairs = new Set<string>();
  for (const { from, to, kind } of edges) {
    if (kind !== 'exclusive' || from === to || !ids.has(from) || !ids.has(to))
      return;
    pairs.add(JSON.stringify([from, to].sort()));
  }
  if (pairs.size !== edges.length) return;
  const stable = staticStoredTitle(layout);
  const index = stateIndex(layout.buttons);
  const palette = bindNativeStoredData(
    layout,
    (b) => ids.has(b.id),
    new Set(),
    () => undefined,
  );
  const writes = new Map<string, Writer>();
  for (const b of codes) {
    if (
      !stable(b) ||
      !b.name.trim() ||
      index.name.get(b.name) !== b ||
      b.nativeOrigin?.scriptRegularExpression !== false ||
      b.nativeOrigin.actionTypeRaw !== 0 ||
      !validWorkingShortcut({ ...b }) ||
      b.copiedRecordingKey ||
      b.copiedShortcutEvent ||
      typeof projectNativeRecordingButton(b, new Set(), false, draft) ===
        'string'
    )
      return;
    if (!b.scriptSource) continue;
    const id = b.scriptIdentifier;
    if (!id || index.id.get(id) !== b) return;
    const program = bindActivationLabels(
      b.scriptSource,
      id,
      new Map(),
      new Map([[id, 1]]),
      undefined,
      {
        self: b.name,
        palette(key) {
          const source = index.id.get(key);
          return source && !source.scriptSource
            ? opaquePaletteColor(palette?.(source)?.fill)
            : undefined;
        },
        nativeState: true,
        controls: new Map(),
        index: new Map(),
      },
    );
    if (!program?.ok || program.value.some((rule) => rule.requires)) return;
    writes.set(b.id, {
      labels: program.value.map((rule) => rule.label),
      feedback: program.feedback,
    });
  }
  return writes;
}
