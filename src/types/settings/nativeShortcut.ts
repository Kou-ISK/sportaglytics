import { resolveArchivedShortcut } from './archivedRecordingShortcut';
// Read-only Cocoa event data. Keyboard bindings on the current OS are separate.
export interface NativeShortcut {
  keys: string;
  unmodifiedKeys: string;
  keyCode: number;
  modifierFlags: number;
}

export function isNativeShortcut(value: unknown): value is NativeShortcut {
  if (typeof value !== 'object' || value === null) return false;
  const event = value as Partial<NativeShortcut>;
  return (
    typeof event.keys === 'string' &&
    event.keys.length <= 64 &&
    typeof event.unmodifiedKeys === 'string' &&
    event.unmodifiedKeys.length <= 64 &&
    typeof event.keyCode === 'number' &&
    Number.isInteger(event.keyCode) &&
    event.keyCode >= 0 &&
    event.keyCode <= 65535 &&
    typeof event.modifierFlags === 'number' &&
    Number.isSafeInteger(event.modifierFlags) &&
    event.modifierFlags >= 0
  );
}

export function nativeShortcutLabel(event?: NativeShortcut): string {
  if (!event) return '';
  const resolved = resolveArchivedShortcut(event);
  if ('label' in resolved) return resolved.label;
  const key = event.unmodifiedKeys || event.keys;
  if (!key || /[\u0000-\u001f\u007f]/u.test(key)) return '';
  const modifiers = [
    [1 << 18, 'Control'],
    [1 << 19, 'Option'],
    [1 << 17, 'Shift'],
    [1 << 20, 'Command'],
  ] as const;
  return [
    ...modifiers
      .filter(([flag]) => (event.modifierFlags & flag) !== 0)
      .map(([, name]) => name),
    key === ' ' ? 'Space' : /^[a-z]$/i.test(key) ? key.toUpperCase() : key,
  ].join('+');
}

export type CopiedRecordingKey = 'C' | 'Shift+C';

export const isCopiedRecordingKey = (
  value: unknown,
): value is CopiedRecordingKey => value === 'C' || value === 'Shift+C';

export function recordingKeyForShortcut(
  event?: NativeShortcut,
): CopiedRecordingKey | undefined {
  // kVK_ANSI_C. Reject extra flags, inconsistent characters and other positions.
  if (event?.keyCode !== 8 || event.unmodifiedKeys !== 'c') return undefined;
  if (event.modifierFlags === 0 && event.keys === 'c') return 'C';
  if (event.modifierFlags === 1 << 17 && event.keys === 'C') return 'Shift+C';
  return undefined;
}

export function validCopiedShortcut(button: Record<string, unknown>): boolean {
  const { copiedRecordingKey, copiedShortcutEvent } = button;
  if (copiedRecordingKey === undefined && copiedShortcutEvent === undefined) return true;
  if (button.type === 'native' || button.hotkey !== undefined) return false;
  return copiedShortcutEvent === undefined
    ? isCopiedRecordingKey(copiedRecordingKey)
    : copiedRecordingKey === undefined && isNativeShortcut(copiedShortcutEvent);
}
