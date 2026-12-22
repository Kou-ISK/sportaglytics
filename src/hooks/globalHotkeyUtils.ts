import { angleIndexForHotkey } from '../shared/media/angleView';
import { isComposingKey } from './workspaceComposition';
import { reservedRecordingKey } from '../types/settings/reservedRecordingKey';
import { chordId, suppressRecordingInput } from '../types/settings/recordingKeyIdentity';
import {
  getKeyboardPlatform,
  usesAppleKeyboard,
} from '../utils/platformShortcut';
import type { HotkeyConfig } from '../types/settings/coreTypes';

export interface KeyboardModifiers {
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  key: string;
}

type HotkeyKeyboardEvent = Pick<
  KeyboardEvent,
  'altKey' | 'code' | 'ctrlKey' | 'key' | 'metaKey' | 'shiftKey'
>;

const getNormalizedPart = (part: string): string => part.trim().toLowerCase();
const normalizeEventKey = (key: string): string =>
  key === ' ' ? ' ' : key.normalize('NFC').toLowerCase();

export const parseElectronKey = (
  electronKey: string,
  platform = getKeyboardPlatform(),
): KeyboardModifiers => {
  const modifiers: KeyboardModifiers = {
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    key: '',
  };

  // Accept old files that stored a literal '+' as the final accelerator part.
  const shortcut = electronKey === '+' || electronKey.endsWith('++') ? electronKey.slice(0, -1) + 'Plus' : electronKey;
  for (const part of shortcut.split('+')) {
    const trimmed = part.trim();
    const normalized = getNormalizedPart(part);

    if (normalized === 'commandorcontrol' || normalized === 'cmdorctrl') {
      if (usesAppleKeyboard(platform)) modifiers.metaKey = true;
      else modifiers.ctrlKey = true;
      continue;
    }
    if (
      normalized === 'command' ||
      normalized === 'cmd' ||
      normalized === 'meta'
    ) {
      modifiers.metaKey = true;
      continue;
    }
    if (normalized === 'control' || normalized === 'ctrl') {
      modifiers.ctrlKey = true;
      continue;
    }
    if (normalized === 'shift') {
      modifiers.shiftKey = true;
      continue;
    }
    if (normalized === 'alt' || normalized === 'option') {
      modifiers.altKey = true;
      continue;
    }
    if (normalized === 'right') {
      modifiers.key = 'arrowright';
      continue;
    }
    if (normalized === 'left') {
      modifiers.key = 'arrowleft';
      continue;
    }
    if (normalized === 'up') {
      modifiers.key = 'arrowup';
      continue;
    }
    if (normalized === 'down') {
      modifiers.key = 'arrowdown';
      continue;
    }

    modifiers.key = normalized === 'space' ? ' ' : normalized === 'plus' ? '+' : trimmed.normalize('NFC').toLowerCase();
  }

  return modifiers;
};

export const matchesHotkeyEvent = (
  event: HotkeyKeyboardEvent,
  modifiers: KeyboardModifiers,
): boolean => {
  const modifiersMatch =
    event.ctrlKey === modifiers.ctrlKey &&
    event.shiftKey === modifiers.shiftKey &&
    event.altKey === modifiers.altKey &&
    event.metaKey === modifiers.metaKey;

  let keyMatch = normalizeEventKey(event.key) === modifiers.key;
  if (!keyMatch && modifiers.shiftKey && /^\d$/.test(modifiers.key)) {
    keyMatch = event.code === `Digit${modifiers.key}`;
  }
  return modifiersMatch && keyMatch;
};

export const countHotkeyModifiers = (key: string): number =>
  key.split('+').length - 1;

export const sortHotkeysBySpecificity = (
  hotkeys: HotkeyConfig[],
): HotkeyConfig[] =>
  [...hotkeys]
    .filter((hotkey) => !hotkey.disabled)
    .sort(
      (left, right) =>
        countHotkeyModifiers(right.key) - countHotkeyModifiers(left.key),
    );

export const shouldIgnoreHotkeyTarget = (
  target: EventTarget | null,
): boolean => {
  if (!(target instanceof Element)) return false;

  const editableAncestor = target.closest(
    'input, textarea, select, dialog, [aria-modal="true"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="combobox"], [role="textbox"], [role="slider"], [role="spinbutton"], [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]',
  );
  return (
    Boolean(editableAncestor) ||
    (target instanceof HTMLElement && Boolean(target.isContentEditable))
  );
};

/** Local controls own their activation keys; other shortcuts can still start
 * from a toolbar button, e.g. ArrowRight to shuttle after a mouse click. */
export const shouldYieldWorkspaceKey = (event: KeyboardEvent): boolean =>
  event.defaultPrevented ||
  isComposingKey(event) ||
  shouldIgnoreHotkeyTarget(event.target) ||
  ((event.key === ' ' || event.key === 'Enter') &&
    event.target instanceof Element &&
    Boolean(
      event.target.closest(
        'button, [role="button"]:not([data-timeline-item-id]), a[href], summary',
      ),
    ));

export const findMatchingHotkey = (
  event: HotkeyKeyboardEvent,
  hotkeys: HotkeyConfig[],
): HotkeyConfig | undefined => {
  // Shift+digit may match both a physical digit and the actual printed
  // symbol. Never choose a recording button by incidental array order.
  let angle: HotkeyConfig | undefined;
  let recording: HotkeyConfig | undefined;
  let ambiguous = false;
  for (const hotkey of hotkeys) {
    const coding = hotkey.id.startsWith('codewindow-');
    if (coding && (suppressRecordingInput(event) || reservedRecordingKey(event, getKeyboardPlatform()))) continue;
    const matches = hotkey.recordingKeyId !== undefined
      ? chordId(event) === hotkey.recordingKeyId
      : matchesHotkeyEvent(event, parseElectronKey(hotkey.key));
    if (!matches) continue;
    if (!coding) {
      // Multiple workspace commands already have an ordered owner. A
      // camera may yield only when there is no other workspace command.
      if (angleIndexForHotkey(hotkey.id) === null) return angle ?? hotkey;
      angle ??= hotkey;
      continue;
    }
    if (recording) ambiguous = true;
    recording = hotkey;
  }
  // Only an exact, executable archive chord may preempt the camera.
  // Legacy text accelerators keep their existing playback precedence.
  if (ambiguous || recording?.recordingConflictOnly) return angle;
  return recording?.recordingKeyId !== undefined ? recording : angle ?? recording;
};

export const findFallbackKeyUpHotkey = (
  event: Pick<KeyboardEvent, 'key'>,
  hotkeys: HotkeyConfig[],
): HotkeyConfig | undefined => {
  const plainKey = normalizeEventKey(event.key);
  return hotkeys.find(
    (hotkey) => parseElectronKey(hotkey.key).key === plainKey,
  );
};

export const shouldResetPlaybackHotkeyState = (
  event: Pick<KeyboardEvent, 'code' | 'key'>,
): boolean => {
  const plainKey = normalizeEventKey(event.key);
  return (
    plainKey === 'arrowright' ||
    plainKey === 'right' ||
    plainKey === 'arrowleft' ||
    plainKey === 'left' ||
    plainKey === 'shift' ||
    plainKey === 'alt' ||
    plainKey === 'meta' ||
    plainKey === 'control' ||
    event.code === 'ControlLeft' ||
    event.code === 'ControlRight' ||
    event.code === 'ShiftLeft' ||
    event.code === 'ShiftRight' ||
    event.code === 'AltLeft' ||
    event.code === 'AltRight' ||
    event.code === 'MetaLeft' ||
    event.code === 'MetaRight'
  );
};
