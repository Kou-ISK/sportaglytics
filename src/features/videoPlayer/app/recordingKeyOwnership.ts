import type { RecordingChord } from '../../../types/settings/archivedRecordingShortcut';
import { usesAppleKeyboard } from '../../../utils/platformShortcut';

export function reservedRecordingKey(
  key: RecordingChord,
  platform: string,
): string | undefined {
  const apple = usesAppleKeyboard(platform);
  const { code, metaKey, ctrlKey, altKey, shiftKey } = key;
  const primary = apple ? metaKey && !ctrlKey : ctrlKey && !metaKey;
  if (code === 'Tab' && !metaKey && !ctrlKey && !altKey)
    return 'Tab によるフォーカス移動を優先します。';
  if (
    primary &&
    ((!shiftKey && !altKey && /^(?:Key[ACNOSVWXZ]|Comma)$/.test(code)) ||
      (shiftKey && !altKey && /^(?:Key[NRSTVZ]|Slash)$/.test(code)) ||
      (altKey && !shiftKey && code === 'KeyO') ||
      (!shiftKey &&
        !altKey &&
        (apple ? /^(KeyM|KeyQ)$/.test(code) : code === 'KeyY')))
  )
    return 'アプリのメニューまたは編集操作がこのキーを使用します。';
  if (
    apple &&
    ((metaKey && /^(?:Tab|Space|KeyH)$/.test(code)) ||
      (metaKey && altKey && code === 'Escape') ||
      (metaKey && shiftKey && /^Digit[345]$/.test(code)) ||
      (ctrlKey && (code === 'Space' || code.startsWith('Arrow'))))
  )
    return 'macOS のシステム操作を優先します。';
  if (
    !apple &&
    (metaKey ||
      (altKey && /^(?:Tab|F4|Space|Escape)$/.test(code)) ||
      (ctrlKey && code === 'Escape') ||
      (ctrlKey && altKey && code === 'Delete'))
  )
    return 'OS のシステム操作を優先します。';
  return undefined;
}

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
