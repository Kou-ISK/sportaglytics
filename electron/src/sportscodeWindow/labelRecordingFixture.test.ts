import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { makeNativeDraft } from './nativeDraft';

it('preserves the synthetic native label authored group and value before opt-in', () => {
  const bytes = Buffer.from(
    readFileSync(
      join(__dirname, 'label-recording.synthetic.b64'),
      'utf8',
    ).trim(),
    'base64',
  );
  const { layout } = makeNativeDraft(bytes, 'Synthetic');
  expect(layout.buttons).toHaveLength(6);
  expect(layout.buttons[3]).toMatchObject({ name: 'Away input', scriptIdentifier: 'visitor' });
  expect(layout.buttons[4].scriptSource).toContain('BUTTON NAME "visitor"');
  expect(layout.buttons[5].scriptSource).toContain('RENAME GROUP "Set Piece"');
  expect(layout.buttons[2]).toMatchObject({
    type: 'native',
    name: 'Feed',
    scriptSource:
      '$s = BUTTON NAME "anchor"\nRENAME $s + " Feed"\nRENAME GROUP "Set Piece"',
    nativeOrigin: { role: 'label', secondaryName: 'Original Group' },
  });
});
