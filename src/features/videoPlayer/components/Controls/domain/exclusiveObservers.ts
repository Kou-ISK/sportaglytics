import { validWorkingShortcut } from '../../../../../types/settings/workingShortcut';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { staticStoredTitle } from './nativeProgram';
import type { Direct } from './nativeLinks/direct';

// A verified exclusive Code pair can be observed after its stop/start is
// committed. No serialized flag, edge number, UI title or role alone is proof.
// Bind only immutable, uniquely named, successfully projected Code endpoints.
// Never grant an input, a link, or a script writer to an endpoint here.
export type ExclusiveReaders = ReadonlySet<string> & {
  readonly trackingIds?: ReadonlySet<string>;
};
export function exclusiveObservers(
  layout: CodeWindowLayout | null,
  direct: Direct,
): ExclusiveReaders | false {
  const { session } = direct;
  const draft = layout?.nativeDraft;
  if (
    !layout ||
    direct.layout !== layout ||
    !draft?.links.length ||
    draft.archiveProfile?.payload !== 'raw' ||
    draft.archiveProfile.documentVersion !== '1.0.1' ||
    session.layout.buttonLinks?.length ||
    session.rejected ||
    session.edges.length !== draft.links.length ||
    session.edges.some((edge) => edge.kind !== 'exclusive')
  )
    return false;
  // Direct also owns unlinked labels reading a linked Code's name or
  // STATE. They consume the graph, but are not endpoints. Keep rejecting
  // any non-Code endpoint or additional controlled writer.
  const endpoints = new Set(
    session.controls.filter((c) => c.linked).map((c) => c.id),
  );
  const fixed = staticStoredTitle(layout);
  const names = new Set<string>();
  const ids = new Set<string>();
  const codes = new Set<string>();
  const lookup = session.get([]);
  for (const b of layout.buttons) {
    if (b.scriptIdentifier) {
      if (ids.has(b.scriptIdentifier)) return false;
      ids.add(b.scriptIdentifier);
    }
    if (b.nativeOrigin?.role !== 'code') {
      if (direct.controlled.has(b.id) && !direct.readers.has(b.id))
        return false;
      continue;
    }
    if (direct.controlled.has(b.id) && !endpoints.has(b.id)) return false;
    if (
      !fixed(b) ||
      !b.name.trim() ||
      names.has(b.name) ||
      (b.scriptSource && !session.ownLabels.has(b.id)) ||
      !validWorkingShortcut({ ...b }) ||
      b.copiedRecordingKey ||
      b.copiedShortcutEvent
    )
      return false;
    names.add(b.name);
    if (!endpoints.has(b.id)) continue;
    const resolved = lookup(b.id);
    if (resolved?.kind !== 'code' || resolved.name !== b.name) return false;
    codes.add(b.id);
  }
  if (!codes.size || codes.size !== endpoints.size) return false;
  const trackingIds = new Set<string>();
  for (const { labels } of session.ownLabels.values())
    for (const label of labels) trackingIds.add(label.trackingId);
  return Object.assign(codes, { trackingIds });
}
