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

it('reads the exact count scripts and keys from the synthetic native archive', () => {
  const bytes = Buffer.from(readFileSync(join(__dirname, 'instance-count.synthetic.b64'), 'utf8'), 'base64');
  const { layout } = makeNativeDraft(bytes, 'Unrelated name');
  const counters = layout.buttons.filter(button => button.scriptIdentifier?.startsWith('counter'));
  expect(counters.map(b => [b.name, b.nativeOrigin?.role, b.nativeOrigin?.shortcut?.keys, b.scriptSource])).toEqual([
    ['Checks', 'code', 'c', 'SHOW COUNT INSTANCES WHERE ROW = ($THIS_BUTTON)'],
    ['Total', 'code', 'k', '$n = count instances\nSHOW $n'],
    ['Previous', 'code', 'u', '$r = COUNT INSTANCES WHERE ROW = "Scrum"\nshow $r'],
    ['Blocked', 'code', 'g', 'SHOW COUNT INSTANCES\nSHOW INSTANCES'],
  ]);
});

it('keeps Report script data and static references separate from unknown archive kinds', () => {
  const bytes = Buffer.from(readFileSync(join(__dirname, 'instance-count.synthetic.b64'), 'utf8'), 'base64');
  const { layout } = makeNativeDraft(bytes, 'Unrelated name');
  const byId = (id:string) => layout.buttons.find(b=>b.scriptIdentifier===id);
  expect(byId('row_ref')).toMatchObject({ name:'Scrum',nativeOrigin:{ role:'code' } });
  expect(byId('tag_ref')).toMatchObject({ name:'Pass',nativeOrigin:{ role:'label' } });
  expect(byId('review')).toMatchObject({nativeOrigin:{ role:'unsupported', shortcut:{keys:'b'} }});
  expect(byId('review')?.scriptSource).toContain('SHOW COUNT $chance\nSHOW $chance');
  expect(byId('filtered')?.scriptSource).toContain('AND END TIME > 5');
});
