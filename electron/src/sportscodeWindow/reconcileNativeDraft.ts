import { recoverObservations } from './recoveredObservations';
import { nativeFlagKeys, nativeFlagsOf } from '../../../src/types/settings/nativeArchiveProfile';
import type { CodeWindowLayout } from '../../../src/types/settings/coreTypes';

export class NativeLinkConflict extends Error {}
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Either reader can know about a field the other one could not handle.
// Never remove a block merely because a more recent reader did not emit it.
function omissions(source: string[], saved: unknown) {
  if (
    !Array.isArray(saved) ||
    saved.length > 120000 ||
    !saved.every((value: unknown) => typeof value === 'string')
  )
    throw new NativeLinkConflict();
  const merged = [...new Set([...source, ...saved])];
  if (merged.length > 120000) throw new NativeLinkConflict();
  return merged;
}

// Called ONLY on direct open after reading the original in the worker.
// A working document can edit titles, keys, scripts, geometry, local controls,
// even delete buttons. Its raw edge list is immutable. Dropping a blocked
// edge on cold reopen could otherwise make an unrelated key start recording.
export function reconcileNativeDraft(
  source: CodeWindowLayout,
  saved: unknown,
): unknown {
  const draft = source.nativeDraft;
  if (!draft?.archiveProfile) return saved;
  if (
    !object(saved) ||
    !object(saved.layout) ||
    !object(saved.layout.nativeDraft)
  )
    throw new NativeLinkConflict();
  const layout = saved.layout;
  const stored = saved.layout.nativeDraft;
  const links = stored.links;
  if (
    !Array.isArray(links) ||
    links.length !== draft.links.length ||
    draft.links.some(({ ref, from, to, kind, unresolved }, i) => {
      const entry: unknown = links[i];
      return (
        !object(entry) ||
        entry.ref !== ref ||
        entry.from !== from ||
        entry.to !== to ||
        entry.kind !== kind ||
        entry.unresolved !== unresolved
      );
    })
  )
    throw new NativeLinkConflict();

  if (!Array.isArray(layout.buttons)) throw new NativeLinkConflict();
  const byId = new Map(source.buttons.map((b) => [b.id, b.nativeOrigin]));
  if (draft.links.length) {
    const linked = new Set(draft.links.flatMap((l) => [l.from, l.to]));
    const byRef = new Map(
      source.buttons.map((b) => [b.nativeOrigin?.ref, b.nativeOrigin]),
    );
    for (const button of layout.buttons) {
      if (!object(button) || typeof button.id !== 'string')
        throw new NativeLinkConflict();
      const canonical = byId.get(button.id);
      const origin = button.nativeOrigin;
      const ref =
        object(origin) && typeof origin.ref === 'number'
          ? origin.ref
          : undefined;
      if (
        !(canonical && linked.has(canonical.ref)) &&
        !(ref !== undefined && linked.has(ref))
      )
        continue;
      const original = canonical ?? byRef.get(ref);
      if (
        !original ||
        button.type !== 'native' ||
        !object(origin) ||
        origin.ref !== original.ref ||
        origin.kind !== original.kind ||
        origin.role !== original.role ||
        (origin.applyLabelBeforeDeactivations !== undefined &&
          origin.applyLabelBeforeDeactivations !==
            original.applyLabelBeforeDeactivations)
      )
        throw new NativeLinkConflict();
    }
  }
  // A detached v4 file has no way to recover a lost boolean. Only a
  // direct reopen can restore it from a matching archived button.
  const flagged = draft.omittedScriptFields.includes('script_regular_expression');
  const buttonOmissions = omissions(draft.omittedButtonFields, stored.omittedButtonFields);
  const recovered = recoverObservations(source, layout.buttons, layout.id === source.id ? buttonOmissions : []);
  const buttons = layout.buttons.map((button: unknown) => {
    if (!object(button) || !object(button.nativeOrigin)) return button;
    const origin = button.nativeOrigin;
    const raw = typeof button.id === 'string' ? byId.get(button.id) : undefined;
    // Even an old copy with no stored flag must not reactivate a mismatched
    // archived control (e.g. a changed id retaining the same raw ref).
    const matches =
      raw &&
      button.type === 'native' &&
      raw.ref === origin.ref &&
      raw.kind === origin.kind &&
      raw.role === origin.role;
    const refreshed = { ...origin };
    delete refreshed.actionTypeRaw;
    delete refreshed.chartRaw;
    delete refreshed.autoloadRenamesRaw;
    if (matches && raw.autoloadRenamesRaw !== undefined)
      refreshed.autoloadRenamesRaw = raw.autoloadRenamesRaw;
    if (matches && raw.chartRaw !== undefined) refreshed.chartRaw = raw.chartRaw;
    if (matches) {
      // Immutable observations can be absent or stale in earlier working
      // files. Restore whole records, never combine two Cocoa events or
      // two sets of start/stop controls. Local edits live on the button.
      for (const key of [
        'sourceTiming',
        'shortcut',
        'shortcutReadStatus',
        'applyLabelBeforeDeactivations',
      ] as const) {
        delete refreshed[key];
        if (raw[key] !== undefined) refreshed[key] = raw[key];
      }
      const appearance = recovered.appearances.get(String(button.id));
      if (appearance) refreshed.appearance = appearance;
      if (raw.actionTypeRaw !== undefined) refreshed.actionTypeRaw = raw.actionTypeRaw;
      for (const key of nativeFlagKeys) delete refreshed[key];
      Object.assign(refreshed, nativeFlagsOf(raw));
    }
    if (flagged || origin.scriptRegularExpression !== undefined || !matches)
      refreshed.scriptRegularExpression = matches
        ? raw.scriptRegularExpression
        : 'unreadable';
    return { ...button, nativeOrigin: refreshed };
  });
  // A direct reopen has the matching original bytes. Only positive evidence
  // of a decoded number (including 0) can clear the old omission marker.
  const omissionsOnOpen = omissions(draft.omittedWindowFields, stored.omittedWindowFields);
  const decoded = new Set<string>();
  if (draft.archiveProfile.documentVersion) decoded.add('m_documentVersion');
  if (draft.defaultLeadSeconds !== undefined) decoded.add('m_defaultLeadTime');
  if (typeof draft.isReadOnly === 'boolean') decoded.add('m_isReadOnly');
  if (typeof draft.mergeInstancesDuringCoding === 'boolean') decoded.add('m_mergeInstancesDuringCoding');
  const recoverCanvas =
    layout.id === source.id &&
    stored.appearance === undefined &&
    omissionsOnOpen.includes('m_backgroundColor') &&
    !draft.omittedWindowFields.includes('m_backgroundColor') &&
    draft.appearance?.fill !== undefined;
  if (recoverCanvas) decoded.add('m_backgroundColor');
  const omittedWindowFields = omissionsOnOpen.filter(name => !decoded.has(name));
  // Reconstruct the raw observations from the actual bytes on every open,
  // including older drafts without a profile. Do not write until explicit save.
  return {
    ...saved,
    layout: {
      ...layout,
      buttons,
      nativeDraft: {
        ...stored,
        ...(recoverCanvas ? { appearance: draft.appearance } : {}),
        defaultLeadSeconds: draft.defaultLeadSeconds,
        mergeInstancesDuringCoding: draft.mergeInstancesDuringCoding,
        isReadOnly: draft.isReadOnly,
        windowOpacityRaw: draft.windowOpacityRaw,
        linkVisibilityModeRaw: draft.linkVisibilityModeRaw,
        backgroundImageFillTypeRaw: draft.backgroundImageFillTypeRaw,
        showIPadGuidesRaw: draft.showIPadGuidesRaw,
        rememberedWindowFrameRaw: draft.rememberedWindowFrameRaw,
        omittedWindowFields,
        omittedScriptFields: omissions(
          draft.omittedScriptFields,
          stored.omittedScriptFields,
        ),
        omittedButtonFields: buttonOmissions.filter(field =>
          !recovered.decoded.has(field) && (draft.omittedButtonFields.includes(field) ||
          !nativeFlagKeys.some(key=>'m_'+key===field))),
        omittedLinkFields: omissions(
          draft.omittedLinkFields,
          stored.omittedLinkFields,
        ),
        links: draft.links,
        archiveProfile: draft.archiveProfile,
      },
    },
  };
}
