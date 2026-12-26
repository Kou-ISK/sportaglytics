import type { CodeWindowButton } from './coreTypes';
import { nativeShortcutLabel } from './nativeShortcut';
import { formatShortcutLabel } from '../../utils/platformShortcut';

// STCW only. Absence inherits the archive. null explicitly releases its key.
export interface WorkingShortcut {
  key: string | null;
  show: boolean;
}

export function isWorkingShortcut(value: unknown): value is WorkingShortcut {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    !('key' in value) ||
    !('show' in value) ||
    typeof value.show !== 'boolean' ||
    Object.keys(value).length !== 2
  )
    return false;
  if (value.key === null) return !value.show;
  if (typeof value.key !== 'string' || value.key.length > 96) return false;
  const parts = value.key.split('+');
  const key = parts.pop();
  const modifiers = ['CommandOrControl', 'Control', 'Meta', 'Alt', 'Shift'];
  return (
    !!key &&
    !/\s|\p{Cc}/u.test(key) &&
    key.length <= 32 &&
    ![
      ...modifiers,
      'Dead',
      'Process',
      'Unidentified',
      'AltGraph',
      'Cmd',
      'Ctrl',
      'Option',
      'Command',
      'CmdOrCtrl',
    ].some((m) => m.toLowerCase() === key.toLowerCase()) &&
    parts.every((p) => modifiers.includes(p)) &&
    new Set(parts).size === parts.length
  );
}

export function validWorkingShortcut(button: Record<string, unknown>): boolean {
  if (button.workingShortcut === undefined) return true;
  const origin = button.nativeOrigin;
  return (
    button.type === 'native' &&
    button.hotkey === undefined &&
    !!origin &&
    typeof origin === 'object' &&
    'role' in origin &&
    (origin.role === 'code' || origin.role === 'label') &&
    isWorkingShortcut(button.workingShortcut)
  );
}

type Source = Pick<CodeWindowButton, 'nativeOrigin' | 'workingShortcut'>;
export function archivedKey(button: Source) {
  return button.workingShortcut === undefined
    ? button.nativeOrigin?.shortcut
    : undefined;
}

export function workingKeyLabel(button: Source, platform = 'portable') {
  const key = button.workingShortcut?.key;
  return key
    ? formatShortcutLabel(key, platform)
    : nativeShortcutLabel(archivedKey(button));
}

// Only presentation and routing metadata may differ. Keep the original
// Cocoa key event, geometry, program and entire graph in the comparison.
export function recordingIdentity(button: CodeWindowButton) {
  const { workingShortcut, ...rest } = button;
  return workingShortcut === undefined || validWorkingShortcut({ ...button })
    ? { ...rest, name: null }
    : { ...button, name: null };
}
