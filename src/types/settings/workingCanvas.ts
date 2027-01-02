import { isCodeWindowReport } from './codeWindowReport';
import { validWorkingLinks } from './workingLinks';
import { recordingIdentity } from './workingShortcut';
import { validWorkingAppearance } from './workingAppearance';
import type { CodeWindowLayout } from './coreTypes';
import { plainCode, validIndependentStarts } from './independentStarts';
import { isTransitionEffect, validTransitionLabels } from './transitionLabels';

// The editor may append a separate STCW graph below the original canvas.
// This height is a comparison input, NEVER proof of an archive or its roles.
// Only the main process can compare the result with a freshly decoded source.
export function validCanvasBase(layout: Record<string, unknown>) {
  const h = layout.workingCanvasBaseHeight;
  return (
    h === undefined ||
    (!!layout.nativeDraft &&
      typeof h === 'number' &&
      Number.isFinite(h) &&
      h > 0 &&
      typeof layout.canvasHeight === 'number' &&
      Number.isFinite(layout.canvasHeight) &&
      layout.canvasHeight <= 65536 &&
      h <= layout.canvasHeight)
  );
}

// An archive without edges can still contain a complete period / filter
// program. Limit the new append marker to the same literal family whose
// observers are already supported. This does not attest the source.
function supportsAppend(draft: CodeWindowLayout['nativeDraft']) {
  if (!draft || draft.isReadOnly || !Array.isArray(draft.links)) return false;
  const p = draft.archiveProfile;
  return draft.links.length > 0 ||
    (draft.isReadOnly === false && p?.payload === 'raw' && p.documentVersion === '1.0.1' &&
      p.innerVersion === 100000 && p.outerVersion === 100000);
}

export function nativeCanvas(
  layout: CodeWindowLayout,
): CodeWindowLayout | undefined {
  if (layout.workingCanvasBaseHeight === undefined) return layout;
  const { workingCanvasBaseHeight, buttonLinks, ...rest } = layout;
  const firstLocal = layout.buttons.findIndex((b) => b.type !== 'native');
  // The last local control may have been removed after moving an imported
  // button into the new space. Its original frame is still compared.
  const split = firstLocal < 0 ? layout.buttons.length : firstLocal;
  if (
    split <= 0 ||
    layout.buttons.length > 2048 ||
    !supportsAppend(layout.nativeDraft) ||
    !validCanvasBase({ ...layout }) ||
    (buttonLinks !== undefined && !Array.isArray(buttonLinks))
  )
    return;
  const buttons = layout.buttons.slice(0, split);
  const ids = new Set(buttons.map((b) => b.id));
  if (buttons.some((b) => typeof b.name !== 'string')) return;
  const titles = new Set(buttons.map((b) => b.name.trim()));
  if (ids.size !== buttons.length || buttons.some((b) => !b.nativeOrigin))
    return;
  const local = new Set<string>();
  for (const b of layout.buttons.slice(split)) {
    if (
      !b.id ||
      ids.has(b.id) ||
      local.has(b.id) ||
      b.nativeOrigin !== undefined ||
      !validWorkingAppearance(b) ||
      b.workingShortcut !== undefined ||
      b.copiedRecordingKey !== undefined ||
      b.copiedShortcutEvent !== undefined ||
      b.scriptIdentifier !== undefined ||
      b.scriptSource !== undefined ||
      b.reportChartView !== undefined ||
      b.groupId !== undefined ||
      b.team !== 'shared' ||
      typeof b.name !== 'string' ||
      !b.name.trim() ||
      !(b.type === 'label'
        ? typeof b.labelValue === 'string' && b.labelValue.trim()
        : plainCode(b) && !titles.has(b.name.trim()))
    )
      return;
    local.add(b.id);
  }
  const links = new Set<string>();
  const pairs = new Set<string>();
  for (const l of buttonLinks ?? []) {
    if (
      !l?.id ||
      links.has(l.id) ||
      l.fromButtonId === l.toButtonId ||
      !local.has(l.fromButtonId) ||
      !local.has(l.toButtonId) ||
      !(
        l.type === 'exclusive' ||
        l.type === 'start' ||
        l.type === 'deactivate' ||
        isTransitionEffect(l.type)
      )
    )
      return;
    links.add(l.id);
    const pair = JSON.stringify([l.fromButtonId, l.toButtonId].sort());
    if (pairs.has(pair)) return;
    pairs.add(pair);
  }
  if (!validIndependentStarts(layout) || !validTransitionLabels(layout)) return;
  return { ...rest, canvasHeight: workingCanvasBaseHeight, buttons };
}

// Compare the original canvas and the original frames, but check each
// edited position against the actual working surface, including new rows.
export function canvasIdentity(full: CodeWindowLayout) {
  const source = nativeCanvas(full);
  if (!source || !validWorkingLinks(source)) return;
  const archived = { ...source };
  delete archived.workingLinks;
  // Report cards are read-only queries, never an input to recording. An
  // unknown shape must remain a mismatch, including embedded instructions.
  if (archived.report !== undefined) {
    if (archived.nativeDraft?.isReadOnly || !isCodeWindowReport(archived.report)) return;
    delete archived.report;
  }
  return {
    ...archived,
    name: null,
    buttons: source.buttons.map((button) => recordingIdentity(button, full)),
  };
}

// Mark only new additions made on a native-only canvas. Never upgrade a
// pre-existing mixed document just because a button was moved or renamed.
export function appendWorkingButtons(
  layout: CodeWindowLayout,
  next: CodeWindowLayout,
) {
  if (
    !supportsAppend(layout.nativeDraft) ||
    layout.workingCanvasBaseHeight !== undefined ||
    layout.buttonLinks?.length ||
    !layout.buttons.every((b) => b.type === 'native' && b.nativeOrigin)
  )
    return next;
  return { ...next, workingCanvasBaseHeight: layout.canvasHeight };
}

export function removeCanvasButtons(
  layout: CodeWindowLayout,
  ids: readonly string[],
) {
  if (layout.nativeDraft?.isReadOnly) return layout;
  const removed = new Set(ids);
  if (
    layout.workingLinks &&
    layout.buttons.some((b) => b.nativeOrigin && removed.has(b.id))
  )
    return layout;
  const next = {
    ...layout,
    buttons: layout.buttons.filter((b) => !removed.has(b.id)),
    buttonLinks: layout.buttonLinks?.filter(
      (l) => !removed.has(l.fromButtonId) && !removed.has(l.toButtonId),
    ),
  };
  if (
    next.workingCanvasBaseHeight !== undefined &&
    !next.buttonLinks?.length &&
    next.buttons.every(
      (b) =>
        b.type === 'native' && b.y + b.height <= next.workingCanvasBaseHeight!,
    )
  ) {
    next.canvasHeight = next.workingCanvasBaseHeight;
    delete next.workingCanvasBaseHeight;
    delete next.buttonLinks;
  }
  return next;
}
