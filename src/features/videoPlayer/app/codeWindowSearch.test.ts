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

it('renames an archived ID and its text consumers together, then changes only authored literals', () => {
  const layout = open();
  const original = structuredClone(layout);
  const idPlan = replaceButtons(layout, 'identifier', 'visit', 'play');
  if (!idPlan.ok) throw Error(idPlan.error);
  expect(idPlan.changes).toHaveLength(2);
  expect(
    idPlan.next.buttons.find((b) => b.scriptIdentifier === 'sideText')
      ?.scriptSource,
  ).toBe('$side = #"playor"\nSHOW $side');
  expect(
    idPlan.next.buttons.find((b) => b.name === 'Away input')?.scriptIdentifier,
  ).toBe('playor');
  const plan = replaceButtons(idPlan.next, 'script', 'Lineout', 'Restart');
  if (!plan.ok) throw Error(plan.error);
  expect(plan.recordings.map((r) => r.after)).toContain(
    'コード「Away input Restart」',
  );
  const saved = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(plan.next)),
  );
  if (!isCodeWindowFilePayload(saved)) throw Error('invalid STCW');
  const projected = resolveRecordingLayout(saved.layout);
  const target = projected.layout?.buttons.find(
    (b) => b.name === 'Away input Restart',
  );
  expect(target?.type).toBe('action');
  expect(target?.nativeOrigin?.shortcut?.keys).toBe('c');
  expect(saved.layout.buttons.map((b) => [b.id, b.nativeOrigin])).toEqual(
    original.buttons.map((b) => [b.id, b.nativeOrigin]),
  );
  expect(saved.layout.nativeDraft).toEqual(original.nativeDraft);
  expect(layout).toEqual(original);
});

it('fails a batch before partial edits, rebinding or changing the role of an input', () => {
  const layout = open();
  const original = structuredClone(layout);
  for (const [from, to] of [
    ['visitor', 'sideText'],
    ['anchor', 'newId'],
    ['event1', 'other'],
    ['visitor', ''],
    ['visitor', 'a b'],
  ]) {
    expect(replaceButtons(layout, 'identifier', from, to).ok).toBe(false);
  }
  for (const [from, to] of [
    ['RENAME', 'SHOW'],
    ['sideText', 'groupText'],
    ['Lineout', 'A" + #"phase'],
    ['Lineout', '\nSHOW $s'],
    ['Lineout', '${team}'],
    ['Lineout', 'z'.repeat(4097)],
  ]) {
    expect(replaceButtons(layout, 'script', from, to).ok).toBe(false);
  }
  expect(layout).toEqual(original);
  const fixed = layout.buttons.find((b) => b.name === 'Drill')!;
  fixed.scriptSource = 'SHOW #"future"';
  expect(replaceButtons(layout, 'identifier', 'visitor', 'future').ok).toBe(
    false,
  );
  fixed.scriptSource = 'UNKNOWN "Lineout"';
  expect(replaceButtons(layout, 'script', 'Lineout', 'Set').ok).toBe(false);
  const target = layout.buttons.find((b) => b.name === 'Away lineout')!;
  expect(replaceButtons(layout, 'script', 'Lineout', 'Set', target.id).ok).toBe(
    true,
  );
  fixed.scriptSource = 'SHOW #"visitor" IN WINDOW "Peer"';
  expect(replaceButtons(layout, 'identifier', 'visitor', 'other').ok).toBe(
    false,
  );
  delete fixed.scriptSource;
  fixed.scriptIdentifier = 'visitor';
  expect(
    replaceButtons(layout, 'identifier', 'visitor', 'other', fixed.id).ok,
  ).toBe(false);
});

it('finds local relationships from both ends without interpreting a legacy type or guessing duplicate IDs', () => {
  const layout = open();
  const [base] = layout.buttons;
  const [first, second] = ['a', 'b'].map((id) => ({
    ...base,
    id,
    name: id,
    type: 'action' as const,
    nativeOrigin: undefined,
  }));
  layout.buttons.push(first, second);
  layout.buttonLinks = [
    { id: 'line', type: 'activate', fromButtonId: 'a', toButtonId: 'b' },
  ];
  const found = searchButtons(
    indexCodeWindow(layout),
    'link',
    '旧設定 activate',
  );
  expect(found.map((r) => r.relations[0].target)).toEqual([second, first]);
  expect(searchButtons(found, 'link', '起動')).toHaveLength(0);
  layout.buttons.push({ ...second });
  const [source] = indexCodeWindow(layout).filter(
    (row) => row.button === first,
  );
  expect(source.relations[0].target).toBeUndefined();
});

it('rebinds native label STATE by ID, edits the literal only and reopens without changing saved keys or origins', () => {
  const doc = open('edit-guards');
  const initial = structuredClone(doc);
  const first = replaceButtons(doc, 'identifier', 'trialKey', 'phaseOwner');
  if (!first.ok) throw Error(first.error);
  expect(first.changes).toHaveLength(2);
  const next = replaceButtons(first.next, 'script', 'Selected', 'Tagged');
  if (!next.ok) throw Error(next.error);
  const saved = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(next.next)),
  );
  if (!isCodeWindowFilePayload(saved)) throw Error('working');
  const b = saved.layout.buttons.find(
    (b) => b.scriptIdentifier === 'phaseOwner',
  )!;
  const read = (active: string[]) =>
    resolveRecordingLayout(saved.layout, active).layout?.buttons.find(
      (b) => b.scriptIdentifier === 'guarded',
    )?.labelValue;
  expect(read([])).toBe('Waiting');
  expect(read([b.id])).toBe('Tagged');
  expect(saved.layout.buttons.map((b) => b.nativeOrigin)).toEqual(
    initial.buttons.map((b) => b.nativeOrigin),
  );
  expect(doc).toEqual(initial);
});

it('replaces only the effective working group and preserves archived secondary text on subsequent edits', () => {
  const doc = open();
  const first = replaceButtons(doc, 'group', 'Trial', 'Stage');
  if (!first.ok) throw Error(first.error);
  expect(
    searchButtons(indexCodeWindow(first.next), 'group', 'Trial'),
  ).toHaveLength(0);
  const value = replaceButtons(first.next, 'label', 'Inside', 'Outside');
  if (!value.ok) throw Error(value.error);
  const second = replaceButtons(value.next, 'group', 'Stage', 'New');
  if (!second.ok) throw Error(second.error);
  const edited = second.next.buttons.find((b) => b.name === 'Outside')!;
  expect(edited.nativeOrigin?.secondaryName).toBe('Trial');
  expect(edited.scriptSource).toBe('RENAME GROUP "New"');
  expect(
    resolveRecordingLayout(second.next).layout?.buttons.find(
      (b) => b.id === edited.id,
    ),
  ).toMatchObject({ name: 'New', labelValue: 'Outside' });
  edited.scriptSource += '\nSHOW "More"';
  expect(replaceButtons(second.next, 'label', 'Outside', 'No').ok).toBe(false);
});

it('keeps an explicit inactive caption separate from codes and unclassified native surfaces', () => {
  const layout = open();
  const item = {
    id: 'caption',
    name: 'Drill',
    type: 'inactive' as const,
    x: 5,
    y: 5,
    width: 60,
    height: 20,
  };
  layout.buttons.push(item);
  const rows = indexCodeWindow(layout);
  expect(
    searchButtons(rows, 'inactive', 'Drill').map((b) => b.button.id),
  ).toEqual(['caption']);
  expect(searchButtons(rows, 'code', 'Drill')).toHaveLength(1);
  const plan = replaceButtons(layout, 'inactive', 'Drill', 'Session');
  if (!plan.ok) throw Error(plan.error);
  expect(plan.recordings).toEqual([]);
  expect(plan.next.buttons.at(-1)).toEqual({ ...item, name: 'Session' });
  expect(resolveRecordingLayout(plan.next).unavailable.has('caption')).toBe(
    true,
  );
  for (const flag of [true, 'unreadable'] as const) {
    layout.nativeDraft!.isReadOnly = flag;
    expect(replaceButtons(layout, 'inactive', 'Drill', 'Other').ok).toBe(false);
    expect(replaceButtons(layout, 'identifier', 'visitor', 'next').ok).toBe(
      false,
    );
  }
});
