import { expect, it } from 'vitest';
import { previewLocalRecordingCopy } from './localRecordingCopy';
import { resolveScriptedLayout } from '../components/Controls/domain/scriptedLayout';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from '../components/Controls/gateways/codeWindowRuntimeFileGateway';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';

const draft = (): CodeWindowLayout => ({
  id: 'window',
  name: 'Match',
  canvasWidth: 180,
  canvasHeight: 100,
  nativeDraft: {
    format: 'sportscode-edit-only-v1',
    offsetX: 0,
    offsetY: 0,
    fallbackRefs: [],
    omittedButtonFields: [],
    omittedLinkFields: [],
    omittedScriptFields: [],
    omittedWindowFields: [],
    links: [{ ref: 4, from: 1, to: 2, kind: 1, unresolved: false }],
  },
  buttons: [
    {
      id: 'team',
      type: 'native',
      name: 'Home',
      scriptIdentifier: 'team',
      x: 2,
      y: 4,
      width: 80,
      height: 30,
      nativeOrigin: { ref: 1, kind: 2, role: 'unsupported' },
    },
    {
      id: 'scrum',
      type: 'native',
      name: 'Original',
      scriptIdentifier: 'original-code',
      scriptSource: 'RENAME #"team" + " Scrum"\r\nSHOW "Ready"',
      x: 2,
      y: 40,
      width: 80,
      height: 30,
      nativeOrigin: {
        ref: 2,
        kind: 0,
        role: 'code',
        sourceTiming: { lagEnabled: true, lagSeconds: 15 },
      },
    },
  ],
});

it('makes a separate local recording action and preserves source buttons and links on reopen', () => {
  const layout = draft();
  const before = JSON.stringify(layout);
  const copy = previewLocalRecordingCopy(layout, 'scrum', 'local');
  expect(copy.ok).toBe(true);
  if (!copy.ok) throw Error(copy.reason);
  expect(copy.recordingName).toBe('Home Scrum');
  expect(JSON.stringify(layout)).toBe(before);
  const disk = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(copy.layout)),
  );
  expect(isCodeWindowFilePayload(disk)).toBe(true);
  expect(disk.version).toBe(4);
  expect(disk.layout.buttons.slice(0, 2)).toEqual(layout.buttons);
  expect(disk.layout.nativeDraft).toEqual(layout.nativeDraft);
  expect(disk.layout.buttonLinks).toBeUndefined();
  expect(disk.layout.buttons[2]).toEqual({
    id: 'local',
    type: 'action',
    name: 'Original',
    scriptSource: layout.buttons[1].scriptSource,
    x: 8,
    y: 78,
    width: 144,
    height: 32,
  });
  disk.layout.buttons[0].name = 'Away';
  const coding = resolveScriptedLayout(disk.layout);
  expect(coding.unavailable).toEqual(new Set(['team', 'scrum']));
  expect(coding.layout?.buttons[2].name).toBe('Away Scrum');
  expect(coding.output.get('local')).toBe('Ready');
});

it('refuses partial scripts, changing dependencies, invalid names and ID collisions', () => {
  for (const bad of [
    'RENAME #"missing"',
    'RENAME ""',
    'SHOW "Ready"\nPUSH BUTTON DOWN "X"',
  ]) {
    const layout = draft();
    layout.buttons[1].scriptSource = bad;
    expect(previewLocalRecordingCopy(layout, 'scrum', 'new').ok).toBe(false);
  }
  const layout = draft();
  expect(previewLocalRecordingCopy(layout, 'scrum', 'scrum').ok).toBe(false);
  layout.buttons[0].scriptSource = 'RENAME "Maybe"';
  expect(previewLocalRecordingCopy(layout, 'scrum', 'new').ok).toBe(false);
  delete layout.buttons[0].scriptSource;
  layout.buttons.push({ ...layout.buttons[0], id: 'duplicate' });
  expect(previewLocalRecordingCopy(layout, 'scrum', 'new').ok).toBe(false);
});

it('declines excessively large layouts without adding an unreachable action', () => {
  const layout = draft();
  layout.canvasHeight = 65537;
  expect(previewLocalRecordingCopy(layout, 'scrum', 'new').ok).toBe(false);
  layout.canvasHeight = 100;
  const original = layout.buttons[1];
  while (layout.buttons.length < 2048)
    layout.buttons.push({ ...original, id: 'extra-' + layout.buttons.length });
  expect(previewLocalRecordingCopy(layout, 'scrum', 'new').ok).toBe(false);
});

it('copies labels as editable local labels and resolves group and value after save and rename', () => {
  const layout = draft();
  const original = layout.buttons[1];
  layout.buttons[1] = {
    ...original,
    name: 'Feed',
    nativeOrigin: { ref: 2, kind: 1, role: 'label', secondaryName: 'Origin' },
    scriptSource:
      '$n = BUTTON NAME "team"\nRENAME $n + " Feed"\nRENAME GROUP "Set Piece"',
  };
  const before = JSON.stringify(layout);
  const result = previewLocalRecordingCopy(layout, 'scrum', 'label', 'label');
  expect(result).toMatchObject({
    ok: true,
    recordingName: 'Set Piece',
    labelValue: 'Home Feed',
  });
  if (!result.ok) throw Error(result.reason);
  expect(JSON.stringify(layout)).toBe(before);
  const disk = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(result.layout)),
  );
  expect(isCodeWindowFilePayload(disk)).toBe(true);
  expect(disk.layout.buttons[2]).toMatchObject({
    type: 'label',
    name: 'Origin',
    labelValue: 'Feed',
    scriptSource: layout.buttons[1].scriptSource,
  });
  expect(disk.layout.buttons[2].nativeOrigin).toBeUndefined();
  expect(disk.layout.buttons[2].scriptIdentifier).toBeUndefined();
  expect(disk.layout.buttonLinks).toBeUndefined();
  disk.layout.buttons[0].name = 'Visitors';
  expect(resolveScriptedLayout(disk.layout).layout?.buttons[2]).toMatchObject({
    name: 'Set Piece',
    labelValue: 'Visitors Feed',
  });
});

it('does not guess a missing group or quietly reuse a code as a label', () => {
  const layout = draft();
  expect(
    previewLocalRecordingCopy(layout, 'scrum', 'label', 'label'),
  ).toMatchObject({ ok: false });
  layout.buttons[1].nativeOrigin = { ref: 2, kind: 1, role: 'label' };
  expect(
    previewLocalRecordingCopy(layout, 'scrum', 'label', 'label'),
  ).toMatchObject({ ok: false });
  layout.buttons[1].nativeOrigin.secondaryName = 'Set Piece';
  layout.buttons[1].scriptSource =
    'RENAME "Known"\nRENAME GROUP ""\nSHOW "Never"';
  expect(
    previewLocalRecordingCopy(layout, 'scrum', 'label', 'label'),
  ).toMatchObject({ ok: false });
  layout.buttons[1].scriptSource =
    'RENAME "Known"\nRENAME GROUP "Known"\nCOUNT INSTANCES';
  expect(
    previewLocalRecordingCopy(layout, 'scrum', 'label', 'label'),
  ).toMatchObject({ ok: false });
  layout.buttons[1].scriptSource = 'RENAME GROUP "Known"';
  expect(previewLocalRecordingCopy(layout, 'scrum', 'action')).toMatchObject({
    ok: false,
  });
});
