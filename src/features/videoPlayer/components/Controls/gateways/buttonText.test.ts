import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { parseBatchRenameCsv } from '../../../../../shared/codeWindowScript/batchRename';
import { previewBatchRename } from '../../../app/previewBatchRename';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { describeScriptBlock } from '../domain/scriptedLayout';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';

function open(name: string) {
  const bytes = Buffer.from(
    readFileSync(
      'electron/src/sportscodeWindow/' + name + '.synthetic.b64',
      'utf8',
    ),
    'base64',
  );
  return makeNativeDraft(bytes, 'Anonymous').layout;
}
function find(layout: CodeWindowLayout, id: string) {
  const button = layout.buttons.find((b) => b.scriptIdentifier === id);
  if (!button) throw Error('Missing ' + id);
  return button;
}
it('previews automatic labels, saves only declared fields, and evaluates the new document independently', () => {
  const source = open('batch-names');
  const before = JSON.stringify(source);
  const csv = parseBatchRenameCsv(',Test\nvisitor,South\nphase,Outcome');
  if (!csv.ok) throw Error(csv.error);
  const change = previewBatchRename(source, csv.value, 0);
  if (!change.ok) throw Error(change.error);
  expect(change.recordings).toContainEqual({
    id: find(source, 'event1').id,
    before: '自動ラベル「Mark → Side / Away input」',
    after: '自動ラベル「Mark → Side / South」',
  });
  const payload: unknown = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(change.next)),
  );
  if (!isCodeWindowFilePayload(payload)) throw Error('Invalid document');
  for (const doc of [source, payload.layout, source]) {
    const next = doc !== source;
    const side = next ? 'South' : 'Away input';
    const run = resolveRecordingLayout(doc);
    const output = find(doc, 'sideText');
    expect(output.name).toBe('Side output');
    expect(run.output.get(output.id)).toBe(side);
    expect(run.statuses.get(find(doc, 'event1').id)).toMatchObject({
      effects: {
        activationRules: [
          { label: { name: side, group: 'Side', trackingId: 'side1' } },
        ],
      },
    });
    expect(run.layout?.buttons).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: side + ' Lineout', type: 'action' }),
        expect.objectContaining({
          name: next ? 'Outcome' : 'Set Piece',
          labelValue: side + ' Throw',
        }),
      ]),
    );
  }
  expect(JSON.stringify(source)).toBe(before);
});

it('does not execute an invalid dependency, keep its previous output or fall through to its title', () => {
  const doc = open('state-text');
  const marker = find(doc, 'marker7');
  const follow = doc.buttons.find(
    (b) => b.nativeOrigin?.shortcut?.keys === 'D',
  )!;
  const name = find(doc, 'zone1');
  const source = find(doc, 'phrase2');
  const other = find(doc, 'pilot');
  const active = () => resolveRecordingLayout(doc, [marker.id]);
  const original = source.scriptSource;
  for (const value of [
    undefined,
    'SHOW ""',
    'SHOW "Open"\nOTHER',
    'SHOW @"note3"',
    'SHOW @"phrase2"',
    'RENAME "Other"\nSHOW "Open"',
    'SHOW "First"\nSHOW "Second"',
    'SHOW #"missing"',
    'SHOW "Open" IN WINDOW "other"',
    'SHOW COUNT INSTANCES',
  ]) {
    source.scriptSource = value;
    const state = active();
    expect(state.unavailable.has(marker.id), value).toBe(true);
    expect(state.unavailable.has(follow.id)).toBe(true);
    expect(state.statuses.get(marker.id)?.status).toBe('blocked');
    expect(state.unavailable.has(other.id)).toBe(false);
  }
  source.scriptSource = original;
  expect(active().unavailable.has(marker.id)).toBe(false);
  const saved = name.scriptIdentifier;
  name.scriptIdentifier = source.scriptIdentifier;
  expect(active().unavailable.has(marker.id)).toBe(true);
  name.scriptIdentifier = saved;
  const link = doc.nativeDraft!.links[0];
  for (const button of [name, source, other]) {
    link.to = button.nativeOrigin!.ref;
    expect(active().unavailable.has(marker.id)).toBe(true);
  }
  expect(describeScriptBlock(active(), marker.id)).toContain(
    '7、8行目の STATE',
  );
  expect(active().recordingRoutes).toBeUndefined();
});

it('checks output references even in a closed branch and separates native sources from local ones', () => {
  const doc = open('state-text');
  const follow = doc.buttons.find(
    (b) => b.nativeOrigin?.shortcut?.keys === 'D',
  )!;
  const provider = find(doc, 'check4');
  const check = () => resolveRecordingLayout(doc);
  expect(check().waiting.has(follow.id)).toBe(true);
  provider.scriptSource = 'SHOW "x"\nUNKNOWN';
  expect(check().waiting.has(follow.id)).toBe(false);
  expect(check().unavailable.has(follow.id)).toBe(true);
  provider.type = 'action';
  delete provider.nativeOrigin;
  provider.scriptSource = 'SHOW "Seen"';
  expect(check().waiting.has(follow.id)).toBe(false);
  expect(check().unavailable.has(follow.id)).toBe(true);
});
