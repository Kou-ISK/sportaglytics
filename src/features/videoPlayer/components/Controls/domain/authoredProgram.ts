import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';

/** Local recording programs never borrow an archive's trust or shortcut
 * projection. Validate the original layout, before unavailable edges or
 * native buttons have been filtered from the coding view. */
export function authoredProgram(layout?: CodeWindowLayout | null): boolean {
  return (
    !!layout &&
    !layout.nativeDraft &&
    layout.buttons.every(
      (button) =>
        button.type !== 'native' &&
        !button.nativeOrigin &&
        !button.copiedRecordingKey &&
        !button.copiedShortcutEvent,
    )
  );
}
