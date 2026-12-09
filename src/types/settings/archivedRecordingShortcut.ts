import type { NativeShortcut, CopiedRecordingKey } from './nativeShortcut';
import { macKeyboardCodes } from './macKeyboardCodes';

export interface RecordingChord {
  code: string;
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}
type Resolution = { chord: RecordingChord; label: string } | { reason: string };

const special: Readonly<Record<string, string>> = {
  '\r': 'Enter',
  '\u0003': 'Enter',
  '\u001b': 'Escape',
  '\t': 'Tab',
  '\u0019': 'Tab',
  '\b': 'Backspace',
  '\u007f': 'Backspace',
  '\uf700': 'ArrowUp',
  '\uf701': 'ArrowDown',
  '\uf702': 'ArrowLeft',
  '\uf703': 'ArrowRight',
  '\uf727': 'Insert',
  '\uf728': 'Delete',
  '\uf729': 'Home',
  '\uf72b': 'End',
  '\uf72c': 'PageUp',
  '\uf72d': 'PageDown',
};
function namedKey(character: string): string | undefined {
  if (character.length !== 1) return undefined;
  const point = character.charCodeAt(0);
  return point >= 0xf704 && point <= 0xf717
    ? 'F' + (point - 0xf703)
    : special[character];
}
const printable = (text: string): boolean =>
  /^[^\p{C}\p{M}]\p{M}*$/u.test(text);
const unknown = '保存文字とキー位置の対応を確認できません。';
export function resolveArchivedShortcut(event: NativeShortcut): Resolution {
  const code = macKeyboardCodes[event.keyCode];
  if (!code) return { reason: 'この Mac キーコードの位置は未確認です。' };
  if (/^(?:Control|Shift|Alt|Meta)(?:Left|Right)$/.test(code))
    return { reason: '修飾キー単独には割り当てられません。' };
  if (/^(?:Lang|AudioVolume|CapsLock|NumLock|ContextMenu)/.test(code))
    return { reason: '入力ソース・システム操作用キーは参照用です。' };
  // NSEvent.deviceIndependentFlagsMask drops device-specific low bits.
  const flags = event.modifierFlags;
  if (flags > 0xffffffff || (flags & 0xff410000) !== 0)
    return { reason: 'Caps Lock・Help または未対応の修飾フラグがあります。' };
  const shiftKey = Boolean(flags & (1 << 17));
  const ctrlKey = Boolean(flags & (1 << 18));
  const altKey = Boolean(flags & (1 << 19));
  const metaKey = Boolean(flags & (1 << 20));
  const named = namedKey(event.keys);
  const base = event.unmodifiedKeys.normalize('NFC');
  const actual = event.keys.normalize('NFC');
  const isFunctionOrNavigation =
    /^(?:F\d+|Arrow\w+|Insert|Delete|Home|End|PageUp|PageDown)$/.test(code);
  if (flags & (1 << 23) && !isFunctionOrNavigation)
    return { reason: 'Fn と通常キーの組み合わせは参照用です。' };
  if (
    flags & (1 << 21) &&
    !code.startsWith('Numpad') &&
    !code.startsWith('Arrow')
  )
    return { reason: 'テンキーのフラグとキー位置が一致しません。' };
  let key: string;
  if (
    isFunctionOrNavigation ||
    /^(?:Enter|NumpadEnter|Tab|Escape|Backspace)$/.test(code)
  ) {
    key = code === 'NumpadEnter' ? 'Enter' : code;
    if (named !== key || namedKey(base) !== key) return { reason: unknown };
  } else if (
    ctrlKey &&
    !altKey &&
    /^[A-Za-z]$/.test(base) &&
    actual.length === 1 &&
    actual.charCodeAt(0) === (base.toUpperCase().charCodeAt(0) & 31)
  ) {
    key = shiftKey ? base.toUpperCase() : base.toLowerCase();
  } else {
    if (!printable(actual) || !printable(base) || named)
      return { reason: unknown };
    if (
      !altKey &&
      actual !== base &&
      !(shiftKey && (actual === base.toUpperCase() || !/^\p{L}$/u.test(base)))
    )
      return { reason: unknown };
    if (code === 'Space' && actual !== ' ' && !altKey)
      return { reason: unknown };
    key = actual;
  }
  const label = [
    ctrlKey && 'Control',
    altKey && 'Option',
    shiftKey && 'Shift',
    metaKey && 'Command',
    key === ' ' ? 'Space' : /^[a-z]$/i.test(key) ? key.toUpperCase() : key,
  ]
    .filter(Boolean)
    .join('+');
  return { chord: { code, key, shiftKey, ctrlKey, altKey, metaKey }, label };
}

export function legacyRecordingEvent(key: CopiedRecordingKey): NativeShortcut {
  return {
    keys: key === 'C' ? 'c' : 'C',
    unmodifiedKeys: 'c',
    keyCode: 8,
    modifierFlags: key === 'C' ? 0 : 1 << 17,
  };
}

type ButtonKeys = {
  hotkey?: string;
  copiedRecordingKey?: CopiedRecordingKey;
  copiedShortcutEvent?: NativeShortcut;
};
export function copiedShortcutLabel(button: ButtonKeys): string {
  if (!button.copiedShortcutEvent) return button.copiedRecordingKey ?? '';
  const result = resolveArchivedShortcut(button.copiedShortcutEvent);
  return 'label' in result ? result.label : '';
}
