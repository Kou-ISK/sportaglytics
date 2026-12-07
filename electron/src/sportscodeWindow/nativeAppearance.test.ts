import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  isNativeButtonOrigin,
  isNativeDraft,
} from '../../../src/types/settings/nativeDraft';
import { decodeAuthoringSnapshot } from './authoringSnapshot';
import { makeNativeDraft } from './nativeDraft';

it('reads archived paint and title settings as inert values and preserves them through JSON', () => {
  const bytes = Buffer.from(
    readFileSync(join(__dirname, 'appearance.synthetic.b64'), 'utf8').trim(),
    'base64',
  );
  const decoded = decodeAuthoringSnapshot(bytes);
  expect(decoded.canvasAppearance).toEqual({
    fill: { r: 0.1, g: 0.2, b: 0.3, a: 1 },
  });
  expect(decoded.buttons[0].appearance).toEqual({
    image: {
      width: 2,
      height: 2,
      pngBase64: expect.stringMatching(/^iVBORw0KGgo/),
    },
    fill: { r: 0.2, g: 0.3, b: 0.4, a: 0.5 },
    border: { r: 1, g: 0, b: 0, a: 1 },
    borderWidth: 0,
    opacity: 0.8,
    showTitle: false,
    showIdentifiers: true,
    wrapText: true,
    name: {
      fontName: 'Helvetica',
      fontSize: 17.5,
      underline: true,
      color: { r: 1, g: 1, b: 1, a: 1 },
    },
  });
  expect(decoded.buttons[1].appearance).toBeUndefined();
  expect(decoded.diagnostics.omittedButtonFields).toContain(
    'm_backgroundCGImage',
  );
  expect(decoded.diagnostics.omittedButtonFields).toContain(
    'm_backgroundColor.cw',
  );
  expect(decoded.diagnostics.omittedWindowFields).not.toContain(
    'm_backgroundColor',
  );

  const { layout } = JSON.parse(
    JSON.stringify(makeNativeDraft(bytes, 'Appearance')),
  );
  const [button] = layout.buttons;
  expect(isNativeDraft(layout.nativeDraft)).toBe(true);
  expect(isNativeButtonOrigin(button.nativeOrigin)).toBe(true);
  expect(button.type).toBe('native');
  expect(button.nativeOrigin.appearance).toEqual(decoded.buttons[0].appearance);
  expect(button.nativeOrigin.frame).toEqual(decoded.buttons[0].frame);
  expect(layout.nativeDraft.appearance).toEqual(decoded.canvasAppearance);
  expect(
    isNativeButtonOrigin({
      ...button.nativeOrigin,
      appearance: { name: { fontName: 'var(--bad)' } },
    }),
  ).toBe(false);
});

it('reads a keyed Cocoa font dictionary and omits duplicate attributes safely', () => {
  const bytes = Buffer.from(
    readFileSync(
      join(__dirname, 'appearance-keyed-font.synthetic.b64'),
      'utf8',
    ).trim(),
    'base64',
  );
  const decoded = decodeAuthoringSnapshot(bytes);
  expect(decoded.buttons[0].appearance?.name).toEqual({
    fontName: 'HelveticaNeue-Bold',
    fontSize: 24,
    underline: true,
    color: { r: 1, g: 1, b: 1, a: 1 },
  });
  expect(decoded.buttons[1].frame).toBeDefined();
  expect(decoded.buttons[1].appearance?.name).toBeUndefined();
  expect(decoded.diagnostics.omittedButtonFields).toContain(
    'm_nameStringAttributes.cw',
  );
  expect(
    JSON.parse(JSON.stringify(makeNativeDraft(bytes, 'Keyed Font'))).layout
      .buttons[0].nativeOrigin.appearance.name,
  ).toEqual(decoded.buttons[0].appearance?.name);
});
