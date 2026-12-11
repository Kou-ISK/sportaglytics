import type { RecordingChord } from './archivedRecordingShortcut';

export const chordId = (key: RecordingChord): string =>
  JSON.stringify([
    key.code,
    key.key.normalize('NFC'),
    key.ctrlKey,
    key.altKey,
    key.shiftKey,
    key.metaKey,
  ]);

export const positionId = (key: RecordingChord): string =>
  JSON.stringify([
    key.code,
    key.ctrlKey,
    key.altKey,
    key.shiftKey,
    key.metaKey,
  ]);

export function suppressRecordingInput(
  event: Pick<KeyboardEvent, 'code'> &
    Partial<Pick<KeyboardEvent, 'getModifierState'>>,
): boolean {
  return Boolean(
    event.getModifierState?.('CapsLock') ||
    event.getModifierState?.('AltGraph') ||
    (event.getModifierState?.('Fn') &&
      !/^(F\d+|Arrow\w+|Insert|Delete|Home|End|PageUp|PageDown)$/.test(
        event.code,
      )),
  );
}
