import type { CodeWindowLayout } from './coreTypes';

// A local pair must be opened explicitly. Keep additional local buttons
// out of imported programs, even when the two documents share IDs.
export function canSendLabelState(layout: CodeWindowLayout): boolean {
  return (
    !!layout.nativeDraft ||
    (layout.buttons.some((b) => b.type === 'toggle' || b.type === 'action') &&
      layout.buttons.every((b) => b.type !== 'native' && !b.nativeOrigin))
  );
}
export function compatibleLabelPair(
  writer: CodeWindowLayout,
  reader: CodeWindowLayout,
): boolean {
  if (writer.nativeDraft || reader.nativeDraft)
    return !!writer.nativeDraft && !!reader.nativeDraft;
  return (
    canSendLabelState(writer) &&
    !reader.buttonLinks?.length &&
    !!reader.buttons.length &&
    reader.buttons.every(
      (b) =>
        b.type === 'label' &&
        !b.nativeOrigin &&
        !b.copiedRecordingKey &&
        !b.copiedShortcutEvent &&
        !b.labelTargetMode &&
        typeof b.labelValue === 'string' &&
        (b.hotkey === undefined || typeof b.hotkey === 'string'),
    )
  );
}
