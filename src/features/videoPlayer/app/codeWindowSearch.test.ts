import { readFileSync } from 'node:fs';
import { makeNativeDraft } from '../../../../electron/src/sportscodeWindow/nativeDraft';
import { expect, it } from 'vitest';
import {
  indexCodeWindow,
  searchButtons,
  replaceButtons,
} from './codeWindowSearch';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from '../components/Controls/gateways/codeWindowRuntimeFileGateway';

function open(name = 'batch-names') {
  const bytes = Buffer.from(
    readFileSync(
      'electron/src/sportscodeWindow/' + name + '.synthetic.b64',
      'utf8',
    ),
    'base64',
  );
  return makeNativeDraft(bytes, 'Sample').layout;
}
it('navigates both endpoints, preserving the unknown kind and rejecting linked edits', () => {
  const doc = open();
  const rows = indexCodeWindow(doc);
  const [anchor] = searchButtons(rows, 'link', 'anchor');
  const edge = doc.nativeDraft!.links[0];
  expect(anchor.saved.identifier).toBe('anchor');
  expect(anchor.relations[0].target).toBe(doc.buttons[1]);
  expect(rows[1].relations[0].target).toBe(anchor.button);
  expect(anchor.relations[0].text).toContain('保存値 ' + edge.kind);
  expect(replaceButtons(doc, 'code', anchor.button.name, 'New').ok).toBe(false);
  expect(resolveRecordingLayout(doc).recordingRoutes).toBeUndefined();
  edge.unresolved = true;
  expect(indexCodeWindow(doc)[0].relations[0].target).toBeUndefined();
});
it('traces STATE dependencies in both directions without activating either button or resolving duplicate IDs', () => {
  const doc = open('state-text');
  const pilot = doc.buttons.find((b) => b.scriptIdentifier === 'pilot')!;
  doc.nativeDraft!.links[0].to = pilot.nativeOrigin!.ref;
  const rows = indexCodeWindow(doc);
  const marker = rows.find((r) => r.saved.identifier === 'marker7')!;
  expect(marker.relations.map((r) => r.target)).toEqual([pilot, pilot]);
  expect(marker.relations.map((r) => r.text)).toEqual([
    '7行目の STATE 参照先',
    '8行目の STATE 参照先',
  ]);
  expect(
    rows
      .find((r) => r.button === pilot)
      ?.relations.filter((r) => r.target === marker.button),
  ).toHaveLength(2);
  expect(resolveRecordingLayout(doc).unavailable.has(marker.button.id)).toBe(
    true,
  );
  doc.buttons[0].scriptIdentifier = 'pilot';
  expect(
    indexCodeWindow(doc).find((r) => r.saved.identifier === 'marker7')!
      .relations,
  ).toEqual([]);
});
it('previews derived recordings and round-trips non-ID fixed values and literal group changes with raw settings intact', () => {
  const doc = open();
  const before = JSON.stringify(doc);
  const rows = indexCodeWindow(doc);
  expect(searchButtons(rows, 'shortcut', 'Shift+U')).toHaveLength(1);
  expect(searchButtons(rows, 'script', 'BUTTON "sideText"')).toHaveLength(1);
  const dependent = replaceButtons(doc, 'code', 'Away input', 'Blue');
  if (!dependent.ok) throw Error(dependent.error);
  expect(dependent.recordings.map((r) => r.after)).toContain(
    'コード「Blue Lineout」',
  );
  let layout = doc;
  for (const [scope, text, after] of [
    ['code', 'Drill', 'Test'],
    ['label', 'Inside', 'Outside'],
    ['group', 'Trial', 'Direction'],
  ] as const) {
    const plan = replaceButtons(layout, scope, text, after);
    if (!plan.ok) throw Error(plan.error);
    expect(plan.recordings).toHaveLength(1);
    layout = plan.next;
  }
  const saved = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
  if (!isCodeWindowFilePayload(saved)) throw Error('working file');
  const result = resolveRecordingLayout(saved.layout);
  expect(result.layout?.buttons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ type: 'action', name: 'Test' }),
      expect.objectContaining({
        type: 'label',
        name: 'Direction',
        labelValue: 'Outside',
      }),
    ]),
  );
  expect(saved.layout.buttons.map((b) => b.nativeOrigin)).toEqual(
    doc.buttons.map((b) => b.nativeOrigin),
  );
  expect(saved.layout.nativeDraft).toEqual(doc.nativeDraft);
  expect(JSON.stringify(doc)).toBe(before);
});
it('refuses unsafe text, partial replacement of a mixed set and changes to a bound STATE name', () => {
  const doc = open();
  for (const bad of [
    '',
    ' a',
    'x"\nSHOW "test',
    'a"',
    '\\',
    '\u2028',
    'x'.repeat(4097),
  ]) {
    expect(replaceButtons(doc, 'group', 'Trial', bad).ok).toBe(false);
  }
  const fixed = doc.buttons.find((b) => b.name === 'Drill')!;
  const scripted = doc.buttons.find((b) => b.name === 'Away lineout')!;
  scripted.name = fixed.name;
  expect(replaceButtons(doc, 'code', 'Drill', 'Play').ok).toBe(false);
  expect(replaceButtons(doc, 'code', 'Drill', 'Play', fixed.id).ok).toBe(true);
  scripted.name = 'Other';
  doc.buttons.at(-1)!.scriptSource =
    'IF (BUTTON "Drill" STATE = 1, RENAME "On")';
  expect(replaceButtons(doc, 'code', 'Drill', 'Play')).toMatchObject({
    ok: false,
    error: expect.stringContaining('STATE'),
  });
});
it('keeps a Report-only query that needs a static label identifier', () => {
  const doc = open();
  const row = doc.buttons.find((b) => b.name === 'Drill')!;
  const tag = doc.buttons.find((b) => b.name === 'Inside')!;
  row.scriptIdentifier = 'row_1';
  tag.scriptIdentifier = 'tag';
  const report = {
    ...row,
    id: 'report',
    name: 'Report',
    scriptIdentifier: 'count',
    nativeOrigin: { ref: 2001, kind: 777, role: 'unsupported' as const },
    scriptSource:
      '$a = #"row_1"\n$chance = #"tag" where row = $a and start time >= 3 and start time <= 5\nSHOW COUNT $chance\nSHOW $chance',
  };
  doc.buttons = [row, tag, report];
  doc.nativeDraft!.links = [];
  expect(resolveRecordingLayout(doc).reportOnly?.has(report.id)).toBe(true);
  expect(replaceButtons(doc, 'group', 'Trial', 'Direction')).toMatchObject({
    ok: false,
    error: expect.stringContaining('Report'),
  });
});
it('does not create or silently change a local alias, but keeps native names literal', () => {
  const doc = open();
  const button = {
    id: 'one',
    type: 'action' as const,
    name: 'West Pass',
    x: 0,
    y: 0,
    width: 60,
    height: 20,
  };
  const local = { ...doc, nativeDraft: undefined, buttons: [button] };
  expect(replaceButtons(local, 'code', 'West', 'Team1').ok).toBe(false);
  button.name = 'Team2 Pass';
  expect(replaceButtons(local, 'code', 'Team2', 'East').ok).toBe(false);
  expect(replaceButtons(doc, 'code', 'Drill', 'Team2 Pass').ok).toBe(true);
});
it('also checks alias expansion after evaluating another local button', () => {
  const button = {
    id: 'one',
    type: 'action' as const,
    name: 'West',
    scriptIdentifier: 'side',
    x: 0,
    y: 0,
    width: 60,
    height: 20,
  };
  const local = {
    ...open(),
    nativeDraft: undefined,
    buttons: [
      button,
      {
        ...button,
        id: 'two',
        name: 'Action',
        scriptIdentifier: '',
        scriptSource: 'RENAME #"side" + " Pass"',
      },
    ],
  };
  const safe = replaceButtons(local, 'code', 'West', 'East');
  if (!safe.ok) throw Error(safe.error);
  expect(safe.recordings.map((r) => r.after)).toContain('コード「East Pass」');
  expect(replaceButtons(local, 'code', 'West', 'Team1')).toMatchObject({
    ok: false,
    error: expect.stringContaining('チーム名'),
  });
});
