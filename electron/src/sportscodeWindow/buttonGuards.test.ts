import { nativeFlagKeys } from '../../../src/types/settings/nativeArchiveProfile';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { makeNativeDraft } from './nativeDraft';
import { reconcileNativeDraft } from './reconcileNativeDraft';
import {
  isNativeButtonOrigin,
} from '../../../src/types/settings/nativeDraft';
import { preserveLockedPositions } from '../../../src/types/settings/lockedPosition';

const bytes = Buffer.from(
  readFileSync(join(__dirname, 'button-guards.synthetic.b64'), 'utf8'),
  'base64',
);
it('reads direct booleans without inventing defaults or promoting transcription to notes', () => {
  const { layout } = makeNativeDraft(bytes, 'Test');
  const flags = layout.buttons.map((b) => b.nativeOrigin!);
  expect(flags[0]).toMatchObject({
    blockDeactivateAll: true,
    blockLabels: false,
    populateTimeline: true,
    frameIsLocked: true,
  });
  expect(flags[1].blockLabels).toBe(true);
  expect(flags[2].blockLabelsUnlessLastDown).toBe(true);
  expect(flags[3]).toMatchObject({
    blockLabels: 'unreadable',
    frameIsLocked: 'unreadable',
    populateTimeline: 'unreadable',
  });
  for (const key of nativeFlagKeys) expect(flags[6][key]).toBeUndefined();
  expect(flags.every(isNativeButtonOrigin)).toBe(true);
  expect(isNativeButtonOrigin({ ...flags[0], blockLabels: 1 })).toBe(false);
  expect(layout.buttons.every((b) => b.notePrompt === undefined)).toBe(true);
  expect(layout.nativeDraft!.omittedButtonFields).toEqual(
    expect.arrayContaining(['m_showLiveTranscription', 'm_blockLabels']),
  );
});
it('recovers flags only for matching raw buttons on direct reopen, preserving edits', () => {
  const doc = makeNativeDraft(bytes, 'Test');
  const copy = JSON.parse(JSON.stringify(doc));
  for (const b of copy.layout.buttons)
    for (const key of nativeFlagKeys) delete b.nativeOrigin[key];
  copy.layout.buttons.reverse();
  copy.layout.buttons.at(-1).name = 'Edited';
  copy.layout.buttons.at(-1).nativeOrigin.blockDeactivateAll = false;
  copy.layout.nativeDraft.omittedButtonFields.push('m_blockDeactivateAll');
  const reopened = reconcileNativeDraft(doc.layout, copy) as typeof doc;
  expect(reopened.layout.buttons.at(-1)).toMatchObject({
    name: 'Edited',
    nativeOrigin: { blockDeactivateAll: true },
  });
  expect(reopened.layout.nativeDraft!.omittedButtonFields).not.toContain(
    'm_blockDeactivateAll',
  );
  expect(reopened.layout.nativeDraft!.omittedButtonFields).toContain(
    'm_blockLabels',
  );
});
it('pins only the locked anchor on multi-edit and permits title and size changes', () => {
  const { layout } = makeNativeDraft(bytes, 'Test');
  const edited = {
    ...layout,
    buttons: layout.buttons.map((b) => ({
      ...b,
      x: 42,
      y: 51,
      name: 'Test',
      width: 98,
    })),
  };
  const result = preserveLockedPositions(layout, edited);
  for (const [i, b] of result.buttons.entries()) {
    const { x, y } = layout.buttons[i].nativeOrigin?.frameIsLocked
      ? layout.buttons[i]
      : edited.buttons[i];
    expect(b).toMatchObject({ x, y, name: 'Test', width: 98 });
  }
});
