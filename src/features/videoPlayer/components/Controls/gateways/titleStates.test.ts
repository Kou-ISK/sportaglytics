import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { createCodeWindowFilePayload, isCodeWindowFilePayload } from './codeWindowRuntimeFileGateway';

function open() {
  const bytes = Buffer.from(readFileSync(
    'electron/src/sportscodeWindow/guarded-flow.synthetic.b64', 'utf8',
  ), 'base64');
  const raw = makeNativeDraft(bytes, 'Fixture');
  const saved = JSON.stringify(createCodeWindowFilePayload(raw.layout));
  const reopened: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(reopened)) throw Error('Invalid document');
  const { layout } = reopened;
  const get = (name: string) => layout.buttons.find(b => b.scriptIdentifier === name)!;
  const view = (ids: string[], guard?: string) => resolveRecordingLayout(
    layout, ids.map(k => get(k).id), undefined,
    guard ? [{ buttonId: get('timer').id, guard }] : [],
  );
  return { layout, get, view, saved };
}

it('projects static titles, exclusive conditions, timer state and labels without saving runtime state', () => {
  const { layout, get, view, saved } = open();
  const timer = get('timer').id;
  const mark = get('mark').id;
  const output = get('watch').id;
  for (const reverse of [false, true]) {
    if (reverse) layout.buttons.reverse();
    for (const ids of [[], ['one', 'two'], ['two', 'one']]) {
      const idle = view(ids);
      expect(idle.waiting.has(timer)).toBe(true);
      expect(idle.waiting.has(mark)).toBe(true);
      expect(idle.output.get(output)).toBe('0');
    }
    for (const [source, other, title] of [['one', 'two', 'Near'], ['two', 'one', 'Far']]) {
      const ready = view([source]);
      expect(ready.layout?.buttons.find(b => b.id === timer)).toMatchObject({
        name: 'Review ' + title, leadTimeSeconds: .25, lagTimeSeconds: 3,
        recordingMode: 'single-click', extendOnRepeat: false,
      });
      expect(ready.statuses.get(timer)).toMatchObject({ effects: { codeGuard: source } });
      const active = view([other, 'timer'], source);
      expect(active.output.get(output)).toBe('1');
      expect(active.layout?.buttons.find(b => b.id === mark)?.labelValue).toBe('Verified');
      expect(active.statuses.get(timer)).toEqual(ready.statuses.get(timer));
      expect(view([other]).waiting.has(mark)).toBe(true);
    }
    if (reverse) layout.buttons.reverse();
    expect(JSON.stringify(createCodeWindowFilePayload(layout))).toBe(saved);
  }
});

it('does not propagate missing, uncertain, cyclic or ambiguous states, even in the idle arm', () => {
  for (const fault of ['link', 'cycle', 'unknown', 'clock', 'ambiguous', 'mixed', 'no-positive', 'two-positive']) {
    const { layout, get, view } = open();
    const timer = get('timer');
    const peer = get('two');
    if (fault === 'link') layout.nativeDraft!.links.push({
      from: peer.nativeOrigin!.ref, to: get('far').nativeOrigin!.ref,
      kind: 1, ref: 2002, unresolved: false,
    });
    if (fault === 'cycle') peer.scriptSource = timer.scriptSource;
    if (fault === 'unknown') peer.scriptSource += '\nUNKNOWN';
    if (fault === 'clock') peer.nativeOrigin!.sourceTiming!.lagEnabled = true;
    if (fault === 'ambiguous') get('near').scriptIdentifier = 'two';
    if (fault === 'mixed') timer.scriptSource = timer.scriptSource!.replace('STATE=0', 'STATE=1');
    if (fault === 'no-positive') timer.scriptSource = timer.scriptSource!.replaceAll('STATE=1', 'STATE=0');
    if (fault === 'two-positive') timer.scriptSource = timer.scriptSource!.replaceAll('STATE=0', 'STATE=1');
    const result = view(['one']);
    expect(result.unavailable.has(timer.id), fault).toBe(true);
    expect(result.output.has(get('watch').id), fault).toBe(false);
    expect(result.statuses.get(get('mark').id)?.status, fault).toBe('blocked');
  }
});

it('does not create name-based aliases or recover expired timer state from the working file', () => {
  const { get, view } = open();
  const watch = get('watch');
  for (const name of ['First', 'Track Near', 'Review Near']) {
    watch.scriptSource = 'SHOW BUTTON "' + name + '" STATE';
    expect(view(['one', 'timer'], 'one').output.has(watch.id)).toBe(false);
  }
  const fresh = open();
  expect(fresh.view([]).output.get(fresh.get('watch').id)).toBe('0');
});

it('binds automatic writes to renamed sources and the guarded timer by ID across a cold read', () => {
  const { get, view, layout, saved } = open();
  layout.buttons.reverse();
  const writer = get('sample').id;
  const expected = [
    { label: { group: 'Route', name: 'Near' }, requires: [
      { buttonId: get('timer').id, recording: true },
      { buttonId: get('one').id, recording: true },
      { buttonId: get('two').id, recording: false },
    ] },
    { label: { group: 'Route', name: 'Far' }, requires: [
      { buttonId: get('timer').id, recording: true },
      { buttonId: get('one').id, recording: false },
      { buttonId: get('two').id, recording: true },
    ] },
    { label: { group: '', name: 'Idle' }, requires: [
      { buttonId: get('timer').id, recording: false },
    ] },
  ];
  for (const ids of [[], ['one', 'two'], ['one', 'timer'], ['two', 'sample', 'timer']]) {
    const result = view(ids, ids.includes('timer') ? 'one' : undefined);
    expect(result.unavailable.has(writer)).toBe(false);
    expect(result.statuses.get(writer)).toMatchObject({ status: 'resolved', effects: { activationRules: expected } });
  }
  layout.buttons.reverse();
  expect(JSON.stringify(createCodeWindowFilePayload(layout))).toBe(saved);
});

it('blocks the entire marker if even a negative, inactive or indirect operand is unsafe', () => {
  for (const fault of ['raw', 'link', 'unknown', 'name', 'title', 'missing', 'writer', 'role', 'duplicate']) {
    const { layout, get, view } = open();
    const writer = get('sample');
    const peer = get('two');
    if (fault === 'raw') layout.nativeDraft!.links.push({
      ref: 765, from: peer.nativeOrigin!.ref, to: get('one').nativeOrigin!.ref, kind: 0, unresolved: false,
    });
    if (fault === 'link') layout.nativeDraft!.omittedLinkFields.push('undecoded');
    if (fault === 'unknown') peer.scriptSource += '\nUNKNOWN';
    if (fault === 'name') writer.scriptSource = writer.scriptSource!.replace('#"two"', '"Second"');
    if (fault === 'title') writer.scriptSource = writer.scriptSource!.replace('#"two"', '"Track Far"');
    if (fault === 'missing') get('timer').scriptIdentifier = 'gone';
    if (fault === 'writer') writer.scriptSource += '\nUNKNOWN';
    if (fault === 'role') peer.nativeOrigin!.role = 'unsupported';
    if (fault === 'duplicate') get('near').scriptIdentifier = 'two';
    const result = view([]);
    expect(result.unavailable.has(writer.id), fault).toBe(true);
    expect(result.statuses.get(writer.id), fault).not.toHaveProperty('effects.activationRules');
  }
});
