import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { makeNativeDraft } from './nativeDraft';
import { isNativeButtonOrigin } from '../../../src/types/settings/nativeDraft';
import { nativeShortcutLabel } from '../../../src/types/settings/nativeShortcut';

it('preserves the assignment independently of its display flag through a document round trip', () => {
  const file = join(__dirname, '../testing/native-shortcuts.synthetic.b64');
  const draft = makeNativeDraft(
    Buffer.from(readFileSync(file, 'utf8'), 'base64'),
    'Synthetic',
  );
  const saved = JSON.parse(JSON.stringify(draft)) as typeof draft;
  const [shown, hidden, empty] = saved.layout.buttons;
  expect(
    saved.layout.buttons.every((button) =>
      isNativeButtonOrigin(button.nativeOrigin),
    ),
  ).toBe(true);
  expect(shown.nativeOrigin?.shortcut).toEqual({
    keys: 'C',
    unmodifiedKeys: 'c',
    keyCode: 8,
    modifierFlags: 131072,
  });
  expect(shown.nativeOrigin?.appearance).toMatchObject({
    showHotkey: true,
    hotkeyText: { fontName: 'Helvetica', fontSize: 17.5, underline: true },
  });
  expect(nativeShortcutLabel(shown.nativeOrigin?.shortcut)).toBe('Shift+C');
  expect(nativeShortcutLabel(hidden.nativeOrigin?.shortcut)).toBe('C');
  expect(hidden.nativeOrigin?.appearance?.showHotkey).toBe(false);
  expect(empty.nativeOrigin?.appearance?.showHotkey).toBe(true);
  expect(empty.nativeOrigin?.shortcut).toBeUndefined();
  expect(
    saved.layout.buttons.every((button) => button.hotkey === undefined),
  ).toBe(true);
});
