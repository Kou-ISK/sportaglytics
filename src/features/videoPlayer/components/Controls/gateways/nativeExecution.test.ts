import { inspectNativeLinks } from '../../../../../shared/codeWindowScript/nativeLinkEvidence';
import {
  getDueAutomaticRecordingEnd,
  repeatAutomaticRecording,
} from '../domain/automaticRecording';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import {
  resolveScriptedLayout,
  describeScriptBlock,
} from '../domain/scriptedLayout';
import { nativeShortcutNotices, resolveCodeWindowKeys } from '../../../app/codeWindowKeyBindings';
import { createCodeWindowFilePayload, isCodeWindowFilePayload } from './codeWindowRuntimeFileGateway';

function documentFor(name: string) {
  const bytes = Buffer.from(
    readFileSync(
      resolve('electron/src/sportscodeWindow', name + '.synthetic.b64'),
      'utf8',
    ),
    'base64',
  );
  const draft = makeNativeDraft(bytes, 'synthetic');
  const copy = JSON.parse(JSON.stringify(draft));
  if (!isCodeWindowFilePayload(copy))
    throw new Error('invalid working document');
  return copy.layout;
}

it.each([
  ['reactive-recording', true],
  ['timed-recording', false],
] as const)(
  'binds %s to the shared lead/lag engine, without changing the stored definition',
  (filename, extendOnRepeat) => {
    const layout = documentFor(filename);
    const original = structuredClone(layout);
    const code = layout.buttons.find(
      (b) => b.nativeOrigin?.shortcut?.keys === 'c',
    )!;
    expect(code.nativeOrigin?.sourceTiming?.lagReactive).toBe(extendOnRepeat);
    expect(resolveScriptedLayout(layout).unavailable.has(code.id)).toBe(true);
    const result = resolveScriptedLayout(layout, true);
    expect(result.unavailable.has(code.id)).toBe(false);
    expect(result.layout?.buttons.find((b) => b.id === code.id)).toMatchObject({
      type: 'action',
      recordingMode: 'single-click',
      leadTimeSeconds: 1.25,
      lagTimeSeconds: 1.5,
      extendOnRepeat,
    });
    expect(layout).toEqual(original);
  },
);
it('resolves names and groups by identifier before checking required text, and blocks partial results', () => {
  const layout = documentFor('script-fields');
  const target = layout.buttons.find((b) => b.scriptIdentifier === 'visitor')!;
  target.name = 'North';
  const code = layout.buttons.find(
    (b) => b.nativeOrigin?.shortcut?.keys === 'c',
  )!;
  const label = layout.buttons.find(
    (b) => b.nativeOrigin?.shortcut?.keys === 'C',
  )!;
  expect(code.name).toBe('');
  expect(label.nativeOrigin?.secondaryName).toBe('');
  const result = resolveScriptedLayout(layout, true);
  expect(result.layout?.buttons.find((b) => b.id === code.id)).toMatchObject({
    type: 'action',
    name: 'North Lineout',
  });
  expect(result.layout?.buttons.find((b) => b.id === label.id)).toMatchObject({
    type: 'label',
    name: 'Set Piece',
    labelValue: 'North Throw',
  });
  label.scriptSource += '\nUNKNOWN';
  const invalid = resolveScriptedLayout(layout, true);
  expect(invalid.unavailable.has(label.id)).toBe(true);
  expect(describeScriptBlock(invalid, label.id)).toContain('スクリプト');
  label.scriptSource = undefined;
  delete label.nativeOrigin!.secondaryName;
  code.scriptSource = undefined;
  const missing = resolveScriptedLayout(layout, true);
  expect(describeScriptBlock(missing, label.id)).toContain('グループ');
  expect(describeScriptBlock(missing, code.id)).toContain('空');
});
it('keeps both endpoints unavailable regardless of shortcut and timing, even for unrecognized edges', () => {
  const layout = documentFor('reactive-recording');
  const [a, b] = layout.buttons.filter((v) => v.nativeOrigin?.shortcut);
  layout.nativeDraft!.links.push({
    ref: 999,
    from: a.nativeOrigin!.ref,
    to: b.nativeOrigin!.ref,
    kind: 987,
    unresolved: false,
  });
  const blocked = resolveScriptedLayout(layout, true);
  for (const { id } of [a, b]) {
    expect(blocked.unavailable.has(id)).toBe(true);
    expect(describeScriptBlock(blocked, id)).toContain('リンク');
  }
});

it.each([
  ['reactive-recording', 6.5],
  ['timed-recording', 5.5],
] as const)(
  'uses the media clock for %s and never extends an already expired interval',
  (file, end) => {
    const raw = documentFor(file);
    const runtime = resolveScriptedLayout(raw, true);
    const code = runtime.layout!.buttons.find(
      (b) => b.nativeOrigin?.shortcut?.keys === 'c',
    )!;
    const session = {
      teamName: '',
      startTime: 4,
      leadTimeSeconds: code.leadTimeSeconds!,
      lagTimeSeconds: code.lagTimeSeconds!,
      automatic: {
        deadline: 4 + code.lagTimeSeconds!,
        duration: code.lagTimeSeconds!,
        extendOnRepeat: code.extendOnRepeat!,
      },
      activateTargets: [],
      activateTargetColors: {},
    };
    const next = repeatAutomaticRecording(session, 5)!;
    expect(next.startTime - next.leadTimeSeconds).toBe(2.75);
    expect(getDueAutomaticRecordingEnd(next, end - 0.01)).toBeNull();
    expect(getDueAutomaticRecordingEnd(next, end + 0.1)).toBe(end);
    expect(repeatAutomaticRecording(next, end)).toBeNull();
    expect(repeatAutomaticRecording(next, 3)).toBe(next);
    expect(getDueAutomaticRecordingEnd(next, 5.2, 5.2)).toBe(5.2);
  },
);

it('retains both endpoint flags and disables only the linked controls in a mixed archive', () => {
  const layout = documentFor('linked-reactive');
  const { rows } = inspectNativeLinks(layout);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    link: { from: 3, to: 4, kind: 2 },
    from: { id: 'native-ref-3', nativeOrigin: { applyLabelBeforeDeactivations: true } },
    to: { id: 'native-ref-4', nativeOrigin: { applyLabelBeforeDeactivations: false } },
    issues: [],
  });
  const runtime = resolveScriptedLayout(layout, true);
  for (const id of ['native-ref-3', 'native-ref-4'])
    expect(runtime.unavailable.has(id)).toBe(true);
  const active = runtime.layout?.buttons.filter(
    (button) => button.nativeOrigin?.shortcut && !runtime.unavailable.has(button.id),
  );
  expect(active?.map((button) => button.type)).toEqual(['action', 'label']);
});

it('quarantines broken endpoints even when the stored unresolved flag is stale', () => {
  const layout = documentFor('linked-reactive');
  const original = layout.nativeDraft!.links[0];
  layout.nativeDraft!.links.push(
    { ...original, from: 3, to: 3 },
    { ...original, ref: 20000, to: 99999 },
  );
  const first = layout.buttons[0];
  layout.buttons.push({ ...first, id: 'duplicate' });
  const second = layout.buttons[1];
  second.nativeOrigin = { ...second.nativeOrigin!, ref: 88888, role: 'code', kind: 0 };
  const evidence = inspectNativeLinks(layout);
  expect(evidence.rows[0].issues).toEqual(expect.arrayContaining([
    'リンク参照の重複', 'ボタン参照の重複 #3', 'ID と参照の不一致 #4',
  ]));
  expect(evidence.rows[1].issues).toContain('自己参照');
  expect(evidence.rows[2].issues).toContain('参照先なし #99999');
  const runtime = resolveScriptedLayout(layout, true);
  for (const id of [first.id, second.id, 'duplicate'])
    expect(runtime.unavailable.has(id)).toBe(true);
  expect(runtime.layout?.buttons.find((button) =>
    button.nativeOrigin?.shortcut?.keys === 'c')?.type).toBe('action');
});

it('projects only explicitly ungrouped native values and preserves unresolved source settings', () => {
  const layout = documentFor('ungrouped-reactive');
  const original = structuredClone(layout);
  const label = layout.buttons.find((b) => b.nativeOrigin?.shortcut?.keys === 'd')!;
  const controls = resolveScriptedLayout(layout, true);
  expect(controls.layout?.buttons.find((b) => b.id === label.id)).toMatchObject({
    type: 'label', name: '', labelValue: 'Away input Throw',
  });
  expect(controls.unavailable.has(label.id)).toBe(false);
  expect(layout).toEqual(original);
  for (const script of ['UNKNOWN', 'RENAME GROUP ""', 'RENAME #"missing"']) {
    label.scriptSource = script;
    expect(resolveScriptedLayout(layout, true).unavailable.has(label.id)).toBe(true);
  }
  label.scriptSource = undefined;
  for (const group of [undefined, '   ']) {
    label.nativeOrigin!.secondaryName = group;
    expect(resolveScriptedLayout(layout, true).unavailable.has(label.id)).toBe(true);
  }
});

it('uses a native label’s stable primary value when only its group is scripted', () => {
  const source = documentFor('resolved-titles');
  const before = structuredClone(source);
  const byKey = (key: string) => source.buttons.find((b) => b.nativeOrigin?.shortcut?.keys === key)!;
  const anchor = byKey('b');
  const code = byKey('c');
  const label = byKey('C');
  const projection = () => resolveScriptedLayout(source, true);
  const projected = projection().layout!.buttons;
  expect(projected.find((b) => b.id === anchor.id)).toMatchObject({
    type: 'label', name: '${Team2} Source', labelValue: '${Team1}',
  });
  expect(projected.find((b) => b.id === code.id)).toMatchObject({
    name: '${Team1} Lineout', type: 'action',
  });
  expect(projected.find((b) => b.id === label.id)).toMatchObject({
    name: 'Team2 Phase', labelValue: '${Team1} Throw',
  });
  expect(source).toEqual(before);
  anchor.name = 'New value';
  expect(projection().layout?.buttons.find((b) => b.id === code.id)?.name).toBe('New value Lineout');
  for (const script of [
    'RENAME GROUP "Source"\nRENAME "Changed"',
    'RENAME GROUP "Source"\nUNKNOWN',
    'RENAME GROUP #"visitor"',
    'RENAME GROUP ""',
    'RENAME GROUP $missing',
  ]) {
    anchor.scriptSource = script;
    const blocked = projection();
    expect(blocked.unavailable.has(code.id)).toBe(true);
    expect(blocked.unavailable.has(label.id)).toBe(true);
  }
});

it('keeps an empty conditional native title inert even when the referenced code exists', () => {
  const layout = documentFor('resolved-titles');
  const before = structuredClone(layout);
  const conditional = layout.buttons.find(
    (button) => button.nativeOrigin?.shortcut?.keys === 'd',
  )!;
  expect(conditional).toMatchObject({
    name: '',
    nativeOrigin: { role: 'label', secondaryName: 'Conditional' },
    scriptSource:
      '$value = BUTTON NAME "visitor"\nIF (BUTTON #"interval" STATE = 1, RENAME $value)',
  });
  const interval = layout.buttons.find(
    (button) => button.scriptIdentifier === 'interval',
  )!;
  expect(interval.nativeOrigin?.role).toBe('code');
  const runtime = resolveScriptedLayout(layout, true);
  expect(runtime.unavailable.has(interval.id)).toBe(false);
  expect(runtime.unavailable.has(conditional.id)).toBe(true);
  expect(runtime.statuses.get(conditional.id)).toMatchObject({
    status: 'blocked',
    issue: { line: 2, code: 'unsupported' },
  });
  expect(runtime.output.has(conditional.id)).toBe(false);
  expect(runtime.layout?.buttons.find((b) => b.id === conditional.id)?.labelValue).toBe('');
  expect(layout).toEqual(before);
});

it('projects the same native state script across explicit empty and named groups without persisting the result', () => {
  const layout = documentFor('state-text');
  const original = structuredClone(layout);
  const find = (key: string) =>
    layout.buttons.find((b) => b.nativeOrigin?.shortcut?.keys === key)!;
  const code = find('c');
  expect(code.scriptIdentifier).toBe('interval');
  const closed = resolveScriptedLayout(layout, true);
  for (const key of ['C', 'd', 'v']) {
    expect(closed.unavailable.has(find(key).id)).toBe(true);
  }
  const active = resolveScriptedLayout(layout, true, [code.id]);
  const read = (key: string) =>
    active.layout?.buttons.find((b) => b.id === find(key).id);
  expect(read('C')).toMatchObject({
    type: 'label',
    name: 'Set Piece',
    labelValue: 'SHOT',
  });
  expect(read('d')).toMatchObject({
    type: 'label',
    name: 'FROM',
    labelValue: 'Loose head',
  });
  expect(read('v')).toMatchObject({
    type: 'label',
    name: '',
    labelValue: 'Loose',
  });
  expect(active.waiting).toEqual(new Set([find('o').id, find('p').id, find('D').id, find('K').id, layout.buttons.find(b=>b.scriptIdentifier==='flow7')!.id]));
  expect(active.output.get(find('C').id)).toBe('SHOT');
  expect(active.unavailable.has(find('j').id)).toBe(true);
  expect(layout).toEqual(original);
  const linked = find('j');
  linked.scriptIdentifier = 'interval';
  code.scriptIdentifier = 'other';
  const unresolved = resolveScriptedLayout(layout, true, [linked.id]);
  expect(unresolved.waiting).toEqual(new Set([find('o').id, find('p').id, find('D').id, find('K').id, layout.buttons.find(b=>b.scriptIdentifier==='flow7')!.id]));
  for (const key of ['C', 'd', 'v'])
    expect(unresolved.unavailable.has(find(key).id)).toBe(true);
});

it('separates dormant archived shortcuts from errors on open, Stop and .stcw reopen', () => {
  const layout = documentFor('state-text');
  const saved = JSON.stringify(createCodeWindowFilePayload(layout));
  const copy: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(copy)) throw new Error('invalid .stcw');
  for (const raw of [layout, copy.layout]) {
    const find = (key: string) => raw.buttons.find(b => b.nativeOrigin?.shortcut?.keys === key)!;
    const code = find('c').id;
    const label = find('C').id;
    for (const ids of [[], [code], []]) {
      const projection = resolveScriptedLayout(raw, true, ids);
      const { waiting, issues } = nativeShortcutNotices(projection, []);
      expect(issues.some(i => i.id === find('j').id && i.message.includes('純正リンク'))).toBe(true);
      expect(issues.some(i => i.id === label)).toBe(false);
      const buttons = projection.layout!.buttons;
      const bindings = resolveCodeWindowKeys(buttons.filter(b => !projection.unavailable.has(b.id)), []);
      const labels = [...bindings.groups.values()].flat().filter(b => b.id === label);
      expect(projection.statuses.get(label)).toMatchObject({
        status: 'resolved',
        effects: {
          opacity: ids.length ? 1 : 0.15, rename: ids.length ? 'SHOT' : '',
          color: ids.length ? 'rgb(255, 0, 0)' : 'rgb(0, 0, 255)',
        },
      });
      expect(projection.statuses.get(find('b').id)).toMatchObject({
        status: 'resolved',
        effects: { color: ids.length ? 'rgb(0, 204, 102)' : 'rgb(102, 51, 0)' },
      });
      const pass = find('g');
      expect(projection.statuses.get(pass.id)).toEqual({
        status: 'resolved',
        effects: { opacity: ids.length ? 1 : 0.4 },
      });
      expect([...bindings.groups.values()].flat().find(b => b.id === pass.id))
        .toMatchObject({ type: 'label', name: 'Play', labelValue: 'Pass' });
      const blocked = find('n');
      expect(find('j').scriptIdentifier).toBe('anchor');
      expect(projection.statuses.get(blocked.id)).toMatchObject({
        status: 'blocked',
        issue: { code: 'unsupported', identifier: 'anchor' },
      });
      expect([...bindings.groups.values()].flat().some(b => b.id === blocked.id)).toBe(false);
      if (ids.length) {
        expect(waiting.map(item => item.id).sort()).toEqual([find('o').id, find('p').id, find('D').id, find('K').id].sort());
        expect(labels.map(b => b.labelValue)).toEqual(['SHOT']);
      } else {
        expect(waiting).toHaveLength(12);
        expect(waiting).toContainEqual({ id: find('K').id, message: 'Never use saved（Shift+K）' });
        expect(waiting).toContainEqual({ id: find('D').id, message: find('D').id + '（Shift+D）' });
        expect(waiting.map(item => item.id)).toEqual(
          expect.arrayContaining([find('u').id, find('y').id]),
        );
        expect(waiting.map(item => item.id)).toContain(find('h').id);
        expect(waiting).toContainEqual({ id: label, message: label + '（Shift+C）' });
        expect(labels).toEqual([]);
        expect(buttons.find(b => b.id === label)).toMatchObject({ type: 'native', name: '' });
        expect(projection.nativeIssues.has(label)).toBe(false);
        expect(projection.output.has(label)).toBe(false);
      }
    }
    expect(JSON.stringify(createCodeWindowFilePayload(raw))).toBe(saved);
  }
});

it('does not hide invalid, reserved or conflicting assignments behind a closed condition', () => {
  const layout = documentFor('state-text');
  const find = (key: string) => layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === key)!;
  const code = find('c').id;
  const label = find('C');
  const expectIssue = (ids: string[] = []) => {
    const runtime = resolveScriptedLayout(layout, true, ids);
    const notices = nativeShortcutNotices(runtime, []);
    expect(notices.waiting.some(i => i.id === label.id)).toBe(false);
    expect(notices.issues.some(i => i.id === label.id)).toBe(true);
  };
  const origin = label.nativeOrigin!;
  const shortcut = origin.shortcut;
  origin.shortcut = find('d').nativeOrigin!.shortcut;
  expectIssue();
  origin.shortcut = { keys: '\t', unmodifiedKeys: '\t', keyCode: 48, modifierFlags: 0 };
  expectIssue();
  origin.shortcut = shortcut;
  delete origin.secondaryName;
  expectIssue();
  origin.secondaryName = 'Group';
  for (const script of [
    'IF (BUTTON #"missing" STATE = 1, RENAME "X")',
    'IF (BUTTON #"interval" STATE = 1, UNKNOWN "X")',
    'IF (BUTTON #"interval" STATE = 1, RENAME "X"',
  ]) {
    label.scriptSource = script;
    expectIssue();
  }
  label.scriptSource = 'IF (BUTTON #"interval" STATE = 1, RENAME "")';
  expectIssue();
  expectIssue([code]);
  label.scriptSource = '$a = ""\nIF (BUTTON #"interval" STATE = 1, $a = "")\nRENAME $a';
  expectIssue([code]);
  label.scriptSource = 'IF (BUTTON #"interval" STATE = 1, RENAME "X")\n' +
    'IF (BUTTON #"interval" STATE = 1, RENAME "Y")';
  expectIssue([code]);
});

it('uses the same archived state truth table after Save As, including the false group branch', () => {
  const source = documentFor('state-text');
  const copy: unknown = JSON.parse(JSON.stringify(createCodeWindowFilePayload(source)));
  if (!isCodeWindowFilePayload(copy)) throw new Error('invalid .stcw');
  for (const layout of [source, copy.layout]) {
    const interval = layout.buttons.find(b => b.scriptIdentifier === 'interval')!;
    const visitor = layout.buttons.find(b => b.scriptIdentifier === 'visitor')!;
    const label = layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === 'b')!;
    const read = (...active: string[]) => resolveScriptedLayout(layout, true, active)
      .layout!.buttons.find(button => button.id === label.id);
    expect(read()).toMatchObject({ name: 'Closed', labelValue: 'Other, state' });
    expect(read(visitor.id)).toMatchObject({ name: 'Closed', labelValue: 'Other, state' });
    expect(read(interval.id)).toMatchObject({ name: 'Phase', labelValue: 'One, active' });
    expect(read(interval.id, visitor.id)).toMatchObject({ name: 'Phase', labelValue: 'Other, state' });
    expect(read()).toMatchObject({ name: 'Closed', labelValue: 'Other, state' });
    expect(label.name).toBe('');
  }
});

it('does not infer an off code from an unresolved or unsafe native anchor', () => {
  const layout = documentFor('state-text');
  const visitor = layout.buttons.find(b => b.scriptIdentifier === 'visitor')!;
  const interval = layout.buttons.find(b => b.scriptIdentifier === 'interval')!;
  const label = layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === 'b')!;
  const assertBlocked = () => {
    for (const ids of [[], [interval.id]]) {
      const result = resolveScriptedLayout(layout, true, ids);
      expect(result.waiting.has(label.id)).toBe(false);
      expect(result.unavailable.has(label.id)).toBe(true);
      expect(result.statuses.get(label.id)?.status).toBe('blocked');
    }
  };
  visitor.scriptIdentifier = 'renamed';
  assertBlocked();
  const linked = layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === 'j')!;
  linked.scriptIdentifier = 'visitor';
  assertBlocked();
  visitor.scriptIdentifier = 'visitor';
  assertBlocked(); // duplicate, including the ineligible linked button
  delete linked.scriptIdentifier;
  visitor.scriptSource = 'SHOW "other"';
  assertBlocked();
  delete visitor.scriptSource;
  visitor.type = 'action';
  assertBlocked(); // a local control is not a native recording anchor
});


it('projects both archived SHOT references and rejects invalid dependencies even if the first matches', () => {
  const layout = documentFor('state-text');
  const byId = (id: string) => layout.buttons.find(b => b.scriptIdentifier === id)!;
  const visitor = byId('visitor');
  const interval = byId('interval');
  const shot = layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === 'C')!;
  for (const ids of [[visitor.id], [interval.id], [visitor.id, interval.id]]) {
    const result = resolveScriptedLayout(layout, true, ids);
    expect(result.unavailable.has(shot.id)).toBe(false);
    expect(result.statuses.get(shot.id)).toMatchObject({
      status: 'resolved', effects: { opacity: 1, color: 'rgb(255, 0, 0)', rename: 'SHOT', show: 'SHOT' },
    });
  }
  for (const patch of [
    { scriptSource: 'SHOW "other"' },
    { scriptIdentifier: 'visitor' },
    { scriptIdentifier: undefined },
  ]) {
    const changed = {
      ...layout,
      buttons: layout.buttons.map(b => b === interval ? { ...b, ...patch } : b),
    };
    const result = resolveScriptedLayout(changed, true, [visitor.id]);
    expect(result.unavailable.has(shot.id)).toBe(true);
    expect(result.waiting.has(shot.id)).toBe(false);
    expect(result.statuses.get(shot.id)?.status).toBe('blocked');
    expect(result.output.has(shot.id)).toBe(false);
  }
});

it('reads only the exact native palette identifier and authored fill, not display or local color', () => {
  const source = documentFor('state-text');
  const palette = source.buttons.filter(b => b.scriptIdentifier?.startsWith('color'));
  expect(palette).toHaveLength(2);
  expect(palette[0].name).toBe(palette[1].name);
  const target = source.buttons.find(b => b.nativeOrigin?.shortcut?.keys === 'g')!;
  target.scriptSource = "BUTTON COLOR #'color11'";
  palette[0].color = '#ff0000';
  palette[0].name = 'Renamed palette';
  source.buttons.reverse();
  const result = resolveScriptedLayout(source, true);
  expect(result.statuses.get(target.id)).toEqual({
    status: 'resolved', effects: { color: 'rgb(0, 204, 102)' },
  });
  expect(result.layout!.buttons.find(b => b.id === target.id))
    .toMatchObject({ type: 'label', name: 'Play', labelValue: 'Pass' });
  expect(resolveScriptedLayout(source, false).unavailable.has(target.id)).toBe(true);
});

it('blocks both branches and the shortcut if even the unused palette is unsafe', () => {
  const source = documentFor('state-text');
  const raw = source.buttons.find(b => b.scriptIdentifier === 'color12')!;
  const { id } = source.buttons.find(b => b.nativeOrigin?.shortcut?.keys === 'b')!;
  const interval = source.buttons.find(b => b.scriptIdentifier === 'interval')!;
  const check = (change: (b: typeof raw, layout: typeof source) => void) => {
    const layout = structuredClone(source);
    const button = layout.buttons.find(b => b.id === raw.id)!;
    change(button, layout);
    for (const active of [[], [interval.id]]) {
      const state = resolveScriptedLayout(layout, true, active);
      expect(state.statuses.get(id)?.status).toBe('blocked');
      expect(state.unavailable.has(id)).toBe(true);
      expect(state.waiting.has(id)).toBe(false);
      const keys = resolveCodeWindowKeys(state.layout!.buttons.filter(b => !state.unavailable.has(b.id)), []);
      const bound = [...keys.groups.values()].flat().map(b => b.id);
      expect(bound).not.toContain(id);
      expect(bound).toContain(interval.id);
    }
  };
  check(b => { delete b.scriptIdentifier; });
  check(b => { b.scriptIdentifier = 'Color12'; });
  check(b => { b.scriptSource = 'BUTTON COLOR #"color12"'; });
  check(b => { b.scriptSource = 'SHOW "unchanged"'; });
  check(b => { b.type = 'label'; });
  check(b => { b.nativeOrigin!.role = 'unsupported'; b.nativeOrigin!.kind = 99; });
  check(b => { b.nativeOrigin!.kind = 0; });
  check(b => { b.nativeOrigin!.kind = 0; b.nativeOrigin!.role = 'code'; });
  check((b, l) => {
    const target = l.buttons.find(item => item.id === id)!;
    target.scriptIdentifier = b.scriptIdentifier;
    delete b.scriptIdentifier;
  });
  check(b => { b.nativeOrigin!.ref += 5000; });
  check(b => { delete b.nativeOrigin!.appearance!.fill; });
  check(b => { b.nativeOrigin!.appearance!.fill!.a = 0.9; });
  check(b => { b.nativeOrigin!.appearance!.opacity = 0.5; });
  check((b, l) => {
    b.nativeOrigin!.appearance!.image = l.buttons.find(item => item.nativeOrigin?.appearance?.image)!
      .nativeOrigin!.appearance!.image;
  });
  check((b, l) => { l.buttons.find(item => item.scriptIdentifier === 'anchor')!.scriptIdentifier = b.scriptIdentifier; });
  check((b, l) => { l.nativeDraft!.links[0].to = b.nativeOrigin!.ref; });
  check((b, l) => { l.buttonLinks = [{ id: 'x', fromButtonId: b.id, toButtonId: 'other', type: 'activate' }]; });
  check((_, l) => { l.nativeDraft!.omittedButtonFields.push('m_backgroundCGImage'); });
});

it('projects paired names and fills on one live Code ID only, through archived and reopened shortcuts', () => {
  const source = documentFor('state-text');
  const saved = JSON.stringify(createCodeWindowFilePayload(source));
  const copy: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(copy)) throw Error('Invalid saved state fixture');
  for (const layout of [source, copy.layout]) {
    const interval = layout.buttons.find(b => b.scriptIdentifier === 'interval')!;
    const visitor = layout.buttons.find(b => b.scriptIdentifier === 'visitor')!;
    const target = layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === 'h')!;
    const read = (active: string[], enabled: boolean) => {
      const state = resolveScriptedLayout(layout, true, active);
      const keys = resolveCodeWindowKeys(state.layout!.buttons.filter(b => !state.unavailable.has(b.id)), []);
      const bound = [...keys.groups.values()].flat().filter(b => b.id === target.id);
      expect(bound).toHaveLength(enabled ? 1 : 0);
      expect(state.unavailable.has(target.id)).toBe(!enabled);
      return { bound, script: state.statuses.get(target.id), waiting: state.waiting.has(target.id) };
    };
    expect(read([], false).waiting).toBe(true);
    expect(read([interval.id], true)).toMatchObject({
      bound: [{ type: 'label', name: 'Result', labelValue: 'From Away input Lineout!' }],
      script: { status: 'resolved', effects: { color: 'rgb(0, 204, 102)' } },
    });
    expect(read([interval.id, visitor.id], false)).toMatchObject({
      script: { status: 'blocked' }, waiting: false,
    });
    expect(read([visitor.id], true)).toMatchObject({
      bound: [{ type: 'label', name: 'Result', labelValue: 'From Away input!' }],
      script: { status: 'resolved', effects: { color: 'rgb(102, 51, 0)' } },
    });
    expect(read([], false).waiting).toBe(true);
    expect(JSON.stringify(createCodeWindowFilePayload(layout))).toBe(saved);
  }
});

it('rejects a paired label when the unused Code or palette is unsafe, without blocking other controls', () => {
  const source = documentFor('state-text');
  const check = (edit: (layout: typeof source, anchor: typeof source.buttons[number]) => void) => {
    const layout = structuredClone(source);
    const interval = layout.buttons.find(b => b.scriptIdentifier === 'interval')!;
    const visitor = layout.buttons.find(b => b.scriptIdentifier === 'visitor')!;
    const target = layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === 'h')!;
    edit(layout, visitor);
    const state = resolveScriptedLayout(layout, true, [interval.id]);
    expect(state.statuses.get(target.id)?.status).toBe('blocked');
    expect(state.unavailable.has(target.id)).toBe(true);
    expect(state.waiting.has(target.id)).toBe(false);
    expect(state.unavailable.has(interval.id)).toBe(false);
  };
  check((layout, anchor) => { layout.nativeDraft!.links[0].from = anchor.nativeOrigin!.ref; });
  check((layout, anchor) => {
    layout.buttonLinks = [{ id: 'l', type: 'activate', fromButtonId: anchor.id, toButtonId: 'other' }];
  });
  check((_, anchor) => { anchor.scriptSource = 'SHOW "other"'; });
  check((_, anchor) => { anchor.nativeOrigin!.role = 'unsupported'; anchor.nativeOrigin!.kind = 99; });
  check((_, anchor) => { anchor.type = 'action'; });
  check((_, anchor) => { anchor.nativeOrigin!.kind = 99; });
  check(layout => { layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === 'h')!.nativeOrigin!.kind = 99; });
  check((_, anchor) => { delete anchor.scriptIdentifier; });
  check(layout => { layout.buttons.find(b => b.scriptIdentifier === 'color12')!.scriptIdentifier = 'visitor'; });
  check(layout => { layout.buttons.find(b => b.scriptIdentifier === 'color12')!.scriptSource = 'SHOW "x"'; });
});

it('keeps the archived group out of conditionally recolored labels before and after Save As', () => {
  const original = documentFor('state-text');
  const saved = JSON.stringify(createCodeWindowFilePayload(original));
  const copy: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(copy)) throw Error('invalid .stcw');
  for (const layout of [original, copy.layout]) {
    const id = (name: string) => layout.buttons.find(b => b.scriptIdentifier === name)!.id;
    const label = layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === 'u')!;
    expect(label.nativeOrigin?.secondaryName).toBe('Archived');
    const project = (active: string[]) => {
      const state = resolveScriptedLayout(layout, true, active);
      const keys = resolveCodeWindowKeys(state.layout!.buttons.filter(b => !state.unavailable.has(b.id)), []);
      return {
        bound: [...keys.groups.values()].flat().filter(b => b.id === label.id),
        script: state.statuses.get(label.id),
        waiting: state.waiting.has(label.id),
      };
    };
    expect(project([])).toMatchObject({ bound: [], waiting: true });
    expect(project([id('interval')])).toMatchObject({
      bound: [{ type: 'label', name: 'Area', labelValue: 'Via Away input Lineout' }],
      script: { status: 'resolved', effects: { color: 'rgb(255, 102, 0)' } },
    });
    expect(project([id('interval'), id('visitor')])).toMatchObject({
      bound: [], waiting: true, script: { status: 'resolved', effects: { rename: '' } },
    });
    expect(project([id('visitor')])).toMatchObject({
      bound: [{ type: 'label', name: 'Area 2', labelValue: 'Away input via' }],
      script: { status: 'resolved', effects: { color: 'rgb(0, 51, 255)' } },
    });
    expect(project([])).toMatchObject({ bound: [], waiting: true });
    expect(JSON.stringify(createCodeWindowFilePayload(layout))).toBe(saved);
  }
});

it('rejects a broken dormant group branch without losing its neighboring label', () => {
  const layout = documentFor('state-text');
  const find = (key: string) => layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === key)!;
  const label = find('u');
  label.scriptSource = label.scriptSource!.replace('RENAME GROUP "Area 2"', 'RENAME GROUP ""');
  const state = resolveScriptedLayout(layout, true, [find('c').id]);
  expect(state.statuses.get(label.id)).toMatchObject({ status: 'blocked' });
  expect(state.unavailable.has(label.id)).toBe(true);
  expect(state.unavailable.has(find('y').id)).toBe(false);
  expect(state.layout!.buttons.find(b => b.id === find('y').id)).toMatchObject({
    type: 'label', name: 'Side', labelValue: 'Via Away input Lineout',
  });
});

it('binds manual Codes by state ID, independent name and color IDs through Save As', () => {
  const source = documentFor('state-text');
  const saved = JSON.stringify(createCodeWindowFilePayload(source));
  const copy: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(copy)) throw Error('Invalid saved Code fixture');
  for (const layout of [source, copy.layout]) {
    const id = (name: string) => layout.buttons.find(b => b.scriptIdentifier === name)!.id;
    const target = id('manual');
    const visitor = id('visitor');
    const interval = id('interval');
    const read = (active: string[], guard?: string) => {
      const state = resolveScriptedLayout(layout, true, active, guard ? [{ buttonId: target, guard }] : []);
      const keys = resolveCodeWindowKeys(state.layout!.buttons.filter(b => !state.unavailable.has(b.id)), []);
      const bound = [...keys.groups.values()].flat().filter(b => b.id === target);
      expect(bound).toHaveLength(state.unavailable.has(target) ? 0 : 1);
      return { bound, script: state.statuses.get(target), waiting: state.waiting.has(target) };
    };
    expect(read([], 'visitor')).toMatchObject({ bound: [], waiting: true });
    expect(read([visitor, interval])).toMatchObject({ bound: [], script: { status: 'blocked' } });
    const open = read([visitor]);
    expect(open).toMatchObject({
      bound: [{ type: 'action', name: 'Phase Same color title.' }],
      script: { status: 'resolved', effects: { codeGuard: 'visitor', color: 'rgb(102, 51, 0)' } },
    });
    expect(read([target], 'visitor')).toEqual(open);
    expect(read([target, interval], 'visitor')).toEqual(open);
    expect(read([interval], 'visitor')).toMatchObject({
      bound: [{ type: 'action', name: 'Phase Away input Lineout.' }],
      script: { status: 'resolved', effects: { codeGuard: 'interval', color: 'rgb(0, 204, 102)' } },
    });
    expect(read([])).toMatchObject({ bound: [], waiting: true });
    expect(JSON.stringify(createCodeWindowFilePayload(layout))).toBe(saved);
  }
});

it('binds guarded timed Codes using archived durations through Save As, independently of local modes', () => {
  const source = documentFor('state-text');
  const saved = JSON.stringify(createCodeWindowFilePayload(source));
  const copy: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(copy)) throw Error('Invalid saved timing fixture');
  for (const layout of [source, copy.layout]) {
    const find = (name: string) => layout.buttons.find(b => b.scriptIdentifier === name)!;
    const pilot = find('pilot');
    for (const [name, lead, extend] of [['Fixed', 0.625, false], ['Extend', 0, true]] as const) {
      const target = find(name.toLowerCase());
      Object.assign(target, { lagTimeSeconds: 99, leadTimeSeconds: 88, extendOnRepeat: !extend });
      const project = (ids: string[], pin = false) => {
        const runtime = resolveScriptedLayout(layout, true, ids, pin ? [{ buttonId: target.id, guard: 'pilot' }] : []);
        const keys = resolveCodeWindowKeys(runtime.layout!.buttons.filter(b => !runtime.unavailable.has(b.id)), []);
        return [...keys.groups.values()].flat().filter(b => b.id === target.id);
      };
      expect(project([])).toEqual([]);
      const initial = project([pilot.id]);
      expect(initial).toMatchObject([{
        type: 'action', name: name + ' Pitch.', recordingMode: 'single-click',
        leadTimeSeconds: lead, lagTimeSeconds: 3, extendOnRepeat: extend,
      }]);
      expect(project([target.id], true)).toEqual(initial);
      expect(project([target.id])).toEqual([]);
      target.nativeOrigin!.sourceTiming!.lagSeconds = 0;
      expect(project([pilot.id])).toEqual([]);
    }
  }
});

it('never starts a partial, timing-ambiguous or linked Code, even with a valid first branch', () => {
  const source = documentFor('state-text');
  const check = (edit: (b: typeof source.buttons[number], layout: typeof source) => void) => {
    const layout = structuredClone(source);
    const target = layout.buttons.find(b => b.scriptIdentifier === 'manual')!;
    const interval = layout.buttons.find(b => b.scriptIdentifier === 'interval')!;
    edit(target, layout);
    const state = resolveScriptedLayout(layout, true, [interval.id]);
    expect(state.unavailable.has(target.id)).toBe(true);
    expect(state.waiting.has(target.id)).toBe(false);
    expect(state.unavailable.has(interval.id)).toBe(false);
  };
  check((b, l) => { l.nativeDraft!.links[0].to = b.nativeOrigin!.ref; });
  check((_, l) => { l.nativeDraft!.links[0].to = l.buttons.find(b => b.scriptIdentifier === 'visitor')!.nativeOrigin!.ref; });
  check(b => { b.nativeOrigin!.sourceTiming = { customLeadEnabled: false, lagEnabled: true, lagSeconds: 3, lagReactive: true }; });
  check(b => { b.nativeOrigin!.sourceTiming = { lagReactive: true, lagEnabled: false }; });
  check(b => { b.scriptSource += '\nUNKNOWN "operation"'; });
  check(b => { b.scriptSource = b.scriptSource!.replace('RENAME $b', 'RENAME GROUP "X"'); });
  check(b => { b.scriptSource = b.scriptSource!.replace('#"color11"', '#"manual"'); });
  check(b => { b.scriptSource = b.scriptSource!.replace('#"color12"', '#"missing"'); });
  check(b => { b.scriptSource = b.scriptSource!.split('\n').slice(0, -1).join('\n'); });
  check((_, l) => { l.buttons.find(b => b.scriptIdentifier === 'color11')!.scriptSource = 'SHOW "X"'; });
});

it('switches one imported label by exact Code name and ID across document saves', () => {
  const source = documentFor('state-text');
  const saved = JSON.stringify(createCodeWindowFilePayload(source));
  const copy: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(copy)) throw Error('Invalid saved reference fixture');
  for (const layout of [source, copy.layout]) {
    const byKey = (key: string) => layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === key)!;
    const visitor = byKey('w');
    const interval = byKey('c');
    const label = byKey('Z');
    const invalid = byKey('q');
    const read = (...active: string[]) => {
      const state = resolveScriptedLayout(layout, true, active);
      const keys = resolveCodeWindowKeys(state.layout!.buttons.filter(b => !state.unavailable.has(b.id)), []);
      const enabled = [...keys.groups.values()].flat();
      expect(enabled.some(b => b.id === invalid.id)).toBe(false);
      expect(describeScriptBlock(state, invalid.id)).toContain('ボタン名が重複');
      return { bound: enabled.filter(b => b.id === label.id), waiting: state.waiting.has(label.id) };
    };
    expect(read()).toEqual({ bound: [], waiting: true });
    expect(read(visitor.id)).toMatchObject({
      bound: [{ type: 'label', name: 'Entry', labelValue: 'Carry' }], waiting: false,
    });
    expect(read(visitor.id, interval.id)).toEqual({ bound: [], waiting: true });
    expect(read(interval.id)).toMatchObject({
      bound: [{ type: 'label', name: 'Stage', labelValue: 'Jump' }], waiting: false,
    });
    expect(read()).toEqual({ bound: [], waiting: true });
    expect(JSON.stringify(createCodeWindowFilePayload(layout))).toBe(saved);
  }
});

it('blocks stale, linked and scripted named Codes before registration without losing the neighbor', () => {
  const source = documentFor('state-text');
  const check = (edit: (visitor: typeof source.buttons[number], layout: typeof source) => void) => {
    const layout = structuredClone(source);
    const byKey = (key: string) => layout.buttons.find(b => b.nativeOrigin?.shortcut?.keys === key)!;
    edit(byKey('w'), layout);
    const result = resolveScriptedLayout(layout, true, [byKey('c').id]);
    expect(result.unavailable.has(byKey('Z').id)).toBe(true);
    expect(result.waiting.has(byKey('Z').id)).toBe(false);
    expect(result.unavailable.has(byKey('c').id)).toBe(false);
  };
  check(b => { b.name = 'Changed'; });
  check((b, l) => { l.nativeDraft!.links[0].to = b.nativeOrigin!.ref; });
  check((b, l) => { l.buttons.find(c => c.nativeOrigin?.shortcut?.keys === 'q')!.name = b.name; });
  check(b => { b.scriptSource = 'RENAME "Unknown state"'; });
  check(b => { b.nativeOrigin!.role = 'unsupported'; b.nativeOrigin!.kind = 99; });
  check(b => { b.type = 'action'; });
});

it('binds a whole conditional label set on a manual Code and exposes only its STATE to a native label', () => {
  const layout = documentFor('state-text');
  const original = JSON.stringify(createCodeWindowFilePayload(layout));
  const copy: unknown = JSON.parse(original);
  if (!isCodeWindowFilePayload(copy)) throw Error('Invalid activation fixture');
  const target = layout.buttons.find(b => b.scriptIdentifier === 'marker7')!;
  for (const document of [layout, copy.layout]) {
    for (const active of [[], [target.id]]) {
      const state = resolveScriptedLayout(document, true, active);
      expect(state.unavailable.has(target.id)).toBe(false);
      expect(state.statuses.get(target.id)).toEqual({
        status: 'resolved', effects: {
          ...(active.length ? {presentation: {color: 'rgb(0, 204, 102)', output: 'North'}} : {}),
          activationRules: [
          { label: { group: 'Zone', name: 'North', trackingId: 'Z9' } },
          { label: { group: 'Phase', name: 'Open', trackingId: 'A1' },
            requires: [{ identifier: 'pilot', buttonId: document.buttons.find(b => b.scriptIdentifier === 'pilot')!.id, recording: true }] },
          { label: { group: '', name: 'Review', trackingId: 'C1' },
            requires: [{ identifier: 'pilot', buttonId: document.buttons.find(b => b.scriptIdentifier === 'pilot')!.id, recording: true }] },
        ] },
      });
      const extra = document.buttons.find(b => b.nativeOrigin?.shortcut?.keys === 'D')!;
      expect(state.waiting.has(extra.id)).toBe(!active.length);
      expect(state.statuses.get(extra.id)).toMatchObject({
        status: 'resolved', effects: active.length
          ? { rename: 'Seen', renameGroup: 'Check', opacity: 1 }
          : { inactiveState: { writesValue: true }, opacity: 0.45 },
      });
      const keys = resolveCodeWindowKeys(state.layout!.buttons.filter(b => !state.unavailable.has(b.id)), []);
      expect([...keys.groups.values()].flat().filter(b => b.id === target.id)).toHaveLength(1);
    }
    expect(JSON.stringify(createCodeWindowFilePayload(document))).toBe(original);
  }
  const blocked = (change: (button: typeof target, doc: typeof layout) => void) => {
    const doc = structuredClone(layout);
    change(doc.buttons.find(b => b.id === target.id)!, doc);
    const state = resolveScriptedLayout(doc, true);
    expect(state.unavailable.has(target.id)).toBe(true);
    expect(state.statuses.get(target.id)).not.toMatchObject({ status: 'resolved' });
    const follow = doc.buttons.find(b => b.nativeOrigin?.shortcut?.keys === 'D')!;
    expect(state.unavailable.has(follow.id)).toBe(true);
    expect(state.waiting.has(follow.id)).toBe(false);
  };
  blocked((button, doc) => { doc.nativeDraft!.links[0].to = button.nativeOrigin!.ref; });
  blocked((_, doc) => { doc.nativeDraft!.omittedScriptFields.push('unknown'); });
  blocked((_, doc) => { doc.nativeDraft!.omittedLinkFields.push('unknown'); });
  blocked((_, doc) => { doc.buttons[0].scriptIdentifier = 'marker7'; });
  const timed = { customLeadEnabled: true, customLeadSeconds: 0, lagEnabled: true, lagSeconds: 3, lagReactive: false };
  blocked(button => { button.nativeOrigin!.sourceTiming = { ...timed, lagReactive: undefined }; });
  blocked(button => { button.nativeOrigin!.kind = 1; button.nativeOrigin!.role = 'label'; });
  blocked(button => { button.scriptSource += '\nUNKNOWN'; });
  const pilot = (doc: typeof layout) => doc.buttons.find(b => b.scriptIdentifier === 'pilot')!;
  blocked((_, doc) => { doc.nativeDraft!.links[0].to = pilot(doc).nativeOrigin!.ref; });
  blocked((_, doc) => { pilot(doc).scriptSource = 'UNKNOWN'; });
  blocked((_, doc) => { pilot(doc).type = 'action'; });
  blocked((_, doc) => { pilot(doc).scriptIdentifier = 'renamed'; });
  blocked((_, doc) => { doc.buttons[0].scriptIdentifier = 'pilot'; });
  blocked((_, doc) => { pilot(doc).nativeOrigin!.sourceTiming = { ...timed, lagSeconds: 0 }; });
  for (const button of [target, pilot(layout)]) {
    button.nativeOrigin!.sourceTiming = timed;
    const view = resolveScriptedLayout(layout, true);
    expect(view.unavailable.has(target.id)).toBe(false);
    expect(view.statuses.get(target.id)).toMatchObject({
      effects: { activationRules: expect.arrayContaining([
        expect.objectContaining({ requires: [{ identifier: 'pilot', buttonId: pilot(layout).id, recording: true }] }),
      ]) },
    });
  }
});
