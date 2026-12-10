import { describe, expect, it } from 'vitest';
import { resolveArchivedShortcut } from './archivedRecordingShortcut';
import { macKeyboardCodes } from './macKeyboardCodes';
import { validCopiedShortcut } from './nativeShortcut';

const byCode = (code: string) =>
  Number(
    Object.keys(macKeyboardCodes).find(
      (id) => macKeyboardCodes[Number(id)] === code,
    ),
  );
const archive = (
  code: string,
  keys: string,
  modifierFlags = 0,
  unmodifiedKeys = keys,
) => ({ keyCode: byCode(code), keys, unmodifiedKeys, modifierFlags });
const shift = 1 << 17;
const ctrl = 1 << 18;
const option = 1 << 19;
const command = 1 << 20;
const numeric = 1 << 21;
const fn = 1 << 23;

describe('archive character and physical-position agreement', () => {
  const symbols = {
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    Space: ' ',
    IntlBackslash: '<',
    IntlYen: '¥',
    IntlRo: '_',
    NumpadDecimal: '.',
    NumpadMultiply: '*',
    NumpadAdd: '+',
    NumpadDivide: '/',
    NumpadSubtract: '-',
    NumpadEqual: '=',
    NumpadComma: ',',
  };
  for (const [code, key] of [
    ...Array.from('abcdefghijklmnopqrstuvwxyz', (key) => [
      'Key' + key.toUpperCase(),
      key,
    ]),
    ...Array.from('0123456789', (key) => ['Digit' + key, key]),
    ...Array.from('0123456789', (key) => ['Numpad' + key, key]),
    ...Object.entries(symbols),
  ]) {
    it('preserves ' + code, () => {
      const event = archive(code, key, code.startsWith('Numpad') ? numeric : 0);
      expect(resolveArchivedShortcut(event)).toMatchObject({
        chord: { code, key },
      });
    });
  }
  for (let index = 0; index < 16; ++index) {
    it('matches modifier mask ' + index, () => {
      const flags = index << 17;
      const key = flags & shift ? 'J' : 'j';
      expect(
        resolveArchivedShortcut(archive('KeyJ', key, flags | 0x100, 'j')),
      ).toMatchObject({
        chord: {
          code: 'KeyJ',
          key,
          shiftKey: !!(flags & shift),
          ctrlKey: !!(flags & ctrl),
          altKey: !!(flags & option),
          metaKey: !!(flags & command),
        },
      });
    });
  }
  for (const [code, raw, key] of [
    ...Array.from({ length: 20 }, (_, i) => [
      'F' + (i + 1),
      String.fromCharCode(0xf704 + i),
      'F' + (i + 1),
    ]),
    ['ArrowLeft', '\uf702', 'ArrowLeft'],
    ['ArrowRight', '\uf703', 'ArrowRight'],
    ['ArrowUp', '\uf700', 'ArrowUp'],
    ['ArrowDown', '\uf701', 'ArrowDown'],
    ['Insert', '\uf727', 'Insert'],
    ['Delete', '\uf728', 'Delete'],
    ['Home', '\uf729', 'Home'],
    ['End', '\uf72b', 'End'],
    ['PageUp', '\uf72c', 'PageUp'],
    ['PageDown', '\uf72d', 'PageDown'],
    ['Backspace', '\u007f', 'Backspace'],
    ['Escape', '\u001b', 'Escape'],
    ['Enter', '\r', 'Enter'],
    ['NumpadEnter', '\u0003', 'Enter'],
    ['Tab', '\t', 'Tab'],
  ]) {
    it('recognizes named ' + code, () => {
      expect(
        resolveArchivedShortcut(
          archive(code, raw, code.startsWith('F') ? fn : 0),
        ),
      ).toMatchObject({ chord: { code, key } });
    });
  }
  it('uses the archived glyph without assuming US legends', () => {
    for (const [event, key] of [
      [archive('KeyQ', 'a'), 'a'],
      [archive('KeyA', 'e\u0301'), 'é'],
      [archive('KeyJ', '∆', option, 'j'), '∆'],
      [archive('Digit2', '@', shift, '2'), '@'],
      [archive('KeyJ', '\n', ctrl, 'j'), 'j'],
    ] as const)
      expect(resolveArchivedShortcut(event)).toMatchObject({ chord: { key } });
  });
  it('preserves uncertain, system and conflicting tuples without activation', () => {
    for (const event of [
      archive('KeyJ', 'Dead'),
      archive('KeyJ', '\u0000'),
      archive('KeyJ', 'j', fn),
      archive('KeyJ', 'j', numeric),
      archive('KeyJ', 'j', 2 ** 32),
      archive('KeyJ', 'j', 1 << 16),
      archive('KeyJ', 'j', 1 << 22),
      archive('KeyJ', 'j', 1 << 28),
      archive('KeyJ', 'k', 0, 'j'),
      archive('ShiftLeft', ''),
      archive('MetaRight', ''),
      archive('CapsLock', ''),
      archive('Lang1', ''),
      archive('AudioVolumeUp', ''),
      archive('F1', '\uf705'),
      archive('F21', '\uf718'),
      archive('KeyC', '\uf729'),
    ]) {
      expect(resolveArchivedShortcut(event)).toHaveProperty('reason');
    }
    const bind = { type: 'action', copiedShortcutEvent: archive('KeyQ', 'a') };
    expect(validCopiedShortcut(bind)).toBe(true);
    for (const patch of [
      { type: 'native' },
      { hotkey: 'A' },
      { copiedRecordingKey: 'C' },
      { copiedShortcutEvent: { keys: 'a' } },
    ])
      expect(validCopiedShortcut({ ...bind, ...patch })).toBe(false);
  });
});
