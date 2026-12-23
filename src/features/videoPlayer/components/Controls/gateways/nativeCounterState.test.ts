import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import {
  nativeShortcutNotices,
  resolveCodeWindowKeys,
} from '../../../app/codeWindowKeyBindings';
import { collectInstanceCounts } from '../domain/instanceCounts';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { describeScriptBlock } from '../domain/scriptedLayout';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';

function open(fixture = 'state-text'): CodeWindowLayout {
  return makeNativeDraft(
    Buffer.from(
      readFileSync(
        'electron/src/sportscodeWindow/' + fixture + '.synthetic.b64',
        'utf8',
      ),
      'base64',
    ),
    'Fixture',
  ).layout;
}
const find = (doc: CodeWindowLayout, id: string) =>
  doc.buttons.find((b) => b.scriptIdentifier === id)!;
const bound = (run: ReturnType<typeof resolveRecordingLayout>) =>
  [
    ...resolveCodeWindowKeys(
      run.layout!.buttons.filter((b) => !run.unavailable.has(b.id)),
      [],
    ).groups.values(),
  ]
    .flat()
    .map((b) => b.id);

it('keeps a timed self counter live as a STATE source, independent of the count, saved ID and key', () => {
  const doc = open();
  const source = find(doc, 'interval');
  const target = find(doc, 'manual');
  const report = find(doc, 'tagCount');
  source.name = 'Restart';
  source.scriptIdentifier = 'r99';
  target.scriptSource = target
    .scriptSource!.replaceAll('"interval"', '"r99"')
    .replace('"Phase " + #"r99" + "."', '#"r99" + " now"');
  report.scriptSource = report.scriptSource!.replace('interval', 'r99');
  doc.buttons.reverse();
  const original = structuredClone(doc);
  const saved: unknown = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(doc)),
  );
  if (!isCodeWindowFilePayload(saved)) throw Error('invalid working document');
  for (const layout of [doc, saved.layout]) {
    for (const active of [[], [source.id]]) {
      const runtime = resolveRecordingLayout(layout, active);
      expect(find(runtime.layout!, 'r99')).toMatchObject({
        recordingMode: 'single-click',
        extendOnRepeat: true,
        leadTimeSeconds: 1.25,
        lagTimeSeconds: 1.5,
      });
      expect(bound(runtime)).toContain(source.id);
      expect(bound(runtime).includes(target.id)).toBe(!!active.length);
      if (active.length)
        expect(find(runtime.layout!, 'manual').name).toBe('Restart now');
      const counts = collectInstanceCounts(
        runtime,
        [
          {
            actionName: 'Restart',
            labels: [{ name: 'Loose' }, { name: 'SHOT' }],
            startTime: 0,
            endTime: 1,
          },
          { actionName: 'Restart', labels: [], startTime: 1, endTime: 2 },
          {
            actionName: 'Other',
            labels: [{ name: 'Loose' }, { name: 'SHOT' }],
            startTime: 2,
            endTime: 3,
          },
        ],
        { team1Name: '', team2Name: '' },
      );
      expect(counts.find((c) => c.buttonId === source.id)?.count).toBe(2);
      expect(counts.find((c) => c.buttonId === report.id)?.count).toBe(1);
    }
  }
  expect(doc).toEqual(original);
});

it('requires one whole name reference and keeps each condition bound to its own fill and initial row', () => {
  const doc = open();
  const source = find(doc, 'interval'),
    other = find(doc, 'visitor'),
    target = find(doc, 'manual');
  target.scriptSource = target.scriptSource!.replaceAll(' + "."', '');
  const output = (ids: string[], guard?: string) =>
    resolveRecordingLayout(
      doc,
      ids,
      undefined,
      guard ? [{ buttonId: target.id, guard }] : [],
    );
  expect(output([]).waiting.has(target.id)).toBe(true);
  const first = output([source.id]);
  expect(first.statuses.get(target.id)).toMatchObject({
    status: 'resolved',
    effects: {
      codeGuard: 'interval',
      color: 'rgb(0, 204, 102)',
      rename: 'Phase Away input Lineout',
    },
  });
  expect(output([source.id, other.id]).unavailable.has(target.id)).toBe(true);
  expect(
    output([other.id, target.id], 'interval').statuses.get(target.id),
  ).toEqual(first.statuses.get(target.id));
  expect(find(output([other.id]).layout!, 'manual').name).toBe(
    'Phase Same color title',
  );
  const valid = target.scriptSource;
  for (const invalid of [
    '#"interval" + #"visitor"',
    '"prefix" + $unknown',
    '"" + #"unknown"',
    'push button up',
    '#"interval" + "x" + #"visitor"',
  ]) {
    target.scriptSource = valid.replace('"Phase " + #"interval"', invalid);
    expect(bound(output([other.id]))).not.toContain(target.id);
  }
});

it('explains references to an unclassified edge without treating linked Codes as stopped or executing a prefix', () => {
  const doc = open();
  const source = find(doc, 'interval'),
    other = find(doc, 'visitor'),
    target = find(doc, 'manual');
  const edge = doc.nativeDraft!.links[0];
  edge.from = source.nativeOrigin!.ref;
  edge.to = other.nativeOrigin!.ref;
  target.scriptSource = target.scriptSource!.replaceAll(' + "."', '');
  for (const active of [[], [source.id], [other.id]]) {
    const run = resolveRecordingLayout(doc, active);
    expect(run.recordingRoutes).toBeUndefined();
    expect(
      [source, target, other].every((b) => run.unavailable.has(b.id)),
    ).toBe(true);
    expect(run.waiting.has(target.id)).toBe(false);
    expect(run.unavailable.has(find(doc, 'tagCount').id)).toBe(true);
    expect(bound(run)).toContain(find(doc, 'pilot').id);
    const notice = describeScriptBlock(run, target.id);
    expect(notice).toContain('3、4、5、6行目の STATE');
    expect(
      nativeShortcutNotices(run, []).issues.find((i) => i.id === target.id)
        ?.message,
    ).toContain(notice);
  }
  target.scriptSource = '// IF (BUTTON #"visitor" STATE=1, EXIT)\nUNKNOWN';
  expect(resolveRecordingLayout(doc).linkedStates?.size).toBeDefined();
  expect(resolveRecordingLayout(doc).linkedStates?.has(target.id)).toBe(false);
  target.scriptSource = 'IF (BUTTON #"visitor" STATE=0, RENAME "X")';
  source.scriptIdentifier = 'visitor';
  expect(resolveRecordingLayout(doc).linkedStates?.has(target.id)).toBe(false);
});

it('does not propagate timing failures, mixed programs or other queries as active state', () => {
  for (const edit of ['timing', 'extra', 'row', 'filtered', 'duplicate-id']) {
    const doc = open(),
      source = find(doc, 'interval'),
      target = find(doc, 'manual');
    if (edit === 'timing') source.nativeOrigin!.sourceTiming!.lagSeconds = 0;
    if (edit === 'extra') source.scriptSource += '\nUNKNOWN';
    if (edit === 'row')
      source.scriptSource = 'SHOW COUNT INSTANCES WHERE ROW = "Other"';
    if (edit === 'filtered')
      source.scriptSource = 'SHOW COUNT "Text" WHERE ROW = ($THIS_BUTTON)';
    if (edit === 'duplicate-id')
      find(doc, 'pilot').scriptIdentifier = 'interval';
    const run = resolveRecordingLayout(doc, [source.id]);
    expect(run.unavailable.has(target.id), edit).toBe(true);
    expect(bound(run)).not.toContain(target.id);
    expect(run.unavailable.has(find(doc, 'tagCount').id)).toBe(true);
  }
});

it('imports state comparisons without rewriting archived scripts or losing keys on reopen', () => {
  const raw = open('comparison-state');
  const original = structuredClone(raw);
  const stored = JSON.parse(JSON.stringify(createCodeWindowFilePayload(raw)));
  if (!isCodeWindowFilePayload(stored)) throw Error('invalid copy');
  expect(find(stored.layout, 'manual').scriptSource).toContain('!= 0');
  expect(stored.layout.buttons.map(b=>[b.scriptSource,b.nativeOrigin?.shortcut]))
    .toEqual(raw.buttons.map(b=>[b.scriptSource,b.nativeOrigin?.shortcut]));
  const project = (layout:CodeWindowLayout, ids:string[]) => {
    const run = resolveRecordingLayout(layout, ids.map(key=>find(layout,key).id));
    return { keys:bound(run), outputs:run.layout!.buttons.map(b=>[b.name,b.labelValue,b.color,b.hotkey]) };
  };
  for(const ids of [[],['interval'],['visitor'],['interval','visitor']]){
    const expected = project(open(),ids);
    expect(project(raw,ids)).toEqual(expected);
    expect(project(stored.layout,ids)).toEqual(expected);
  }
  expect(raw).toEqual(original);
});
