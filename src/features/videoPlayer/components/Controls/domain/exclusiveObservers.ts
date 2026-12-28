import { validWorkingShortcut } from '../../../../../types/settings/workingShortcut';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { staticStoredTitle } from './nativeProgram';
import type { Direct } from './nativeLinks/direct';

// A verified exclusive Code pair can be observed after its stop/start is
// committed. No serialized flag, edge number, UI title or role alone is proof.
// Bind only immutable, uniquely named, successfully projected Code endpoints.
// Never grant an input, a link, or a script writer to an endpoint here.
export function exclusiveObservers(
  layout: CodeWindowLayout | null,
  direct: Direct,
): ReadonlySet<string> | false {
  const { session, controlled } = direct;
  const draft = layout?.nativeDraft;
  if (
    !layout ||
    session.layout !== layout ||
    !draft?.links.length ||
    draft.archiveProfile?.payload !== 'raw' ||
    draft.archiveProfile.documentVersion !== '1.0.1' ||
    layout.buttonLinks?.length ||
    session.rejected ||
    session.edges.length !== draft.links.length ||
    session.edges.some((edge) => edge.kind !== 'exclusive')
  )
    return false;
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
    if (b.nativeOrigin?.role !== 'code') continue;
    if (
      !fixed(b) ||
      !b.name.trim() ||
      names.has(b.name) ||
      b.scriptSource ||
      !validWorkingShortcut({ ...b }) ||
      b.copiedRecordingKey ||
      b.copiedShortcutEvent
    )
      return false;
    names.add(b.name);
    if (!controlled.has(b.id)) continue;
    const resolved = lookup(b.id);
    if (resolved?.kind !== 'code' || resolved.name !== b.name) return false;
    codes.add(b.id);
  }
  return codes.size && codes.size === controlled.size ? codes : false;
}
