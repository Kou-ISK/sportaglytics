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
    'SHOW @"missing"',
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

it('publishes a dependency only after evaluating the entire static chain', () => {
  const source = open('state-text');
  const phase = find(source, 'phrase2');
  const note = find(source, 'note3');
  const marker = find(source, 'marker7');
  phase.scriptSource = 'SHOW @"note3"';
  const resolved = resolveRecordingLayout(source);
  expect(resolved.output.get(phase.id)).toBe('Review');
  expect(resolved.unavailable.has(marker.id)).toBe(false);
  note.scriptSource = 'SHOW CODE "Phase title"';
  const cycle = resolveRecordingLayout(source);
  expect(cycle.unavailable.has(marker.id)).toBe(true);
  expect(cycle.output.has(phase.id)).toBe(false);
  expect(cycle.output.has(note.id)).toBe(false);
});

it('reads authored names, IDs and output across an archive and a separately edited working file', () => {
  const doc = open('document-output');
  const original = JSON.stringify(doc);
  const saved: unknown = JSON.parse(JSON.stringify(createCodeWindowFilePayload(doc)));
  if (!isCodeWindowFilePayload(saved)) throw Error('Invalid output document');
  const copy = saved.layout;
  copy.buttons.reverse();
  find(copy, 'side').name = 'West';
  for (const layout of [doc, copy, doc]) {
    const side = layout === copy ? 'West' : 'East';
    const result = resolveRecordingLayout(layout);
    const text = side + ' attack play';
    expect(result.output.get(find(layout, 'readout').id)).toBe(text);
    expect(result.statuses.get(find(layout, 'receiver').id)).toMatchObject({
      status: 'resolved',
      effects: { rename: text + ' check', renameGroup: 'channel' },
    });
    expect(result.statuses.get(find(layout, 'observe').id)).toMatchObject({
      effects: { activationRules: [{ label: { group: 'Phase', name: text, trackingId: 'x1' } }] },
    });
    const summary = find(layout, 'summary').id;
    const token = find(layout, 'token').id;
    expect(result.unavailable).toEqual(new Set([find(layout, 'loop').id, summary, token, find(layout, 'relay').id]));
    expect(result.statuses.get(summary)).toMatchObject({
      effects: { presentation: { output: side + '/channel', color: 'rgb(0, 0, 255)' } },
    });
    expect(result.statuses.get(token)).toMatchObject({
      effects: { presentation: { output: 'Identity/token/' + text } },
    });
    const active = resolveRecordingLayout(layout, [find(layout, 'base').id]);
    expect(active.statuses.get(summary)).toMatchObject({
      effects: { presentation: { output: text + '/' + side + ' attack', color: 'rgb(255, 0, 0)' } },
    });
  }
  expect(JSON.stringify(doc)).toBe(original);
});

it('rejects ambiguous, moving, linked and out-of-scope readers without falling back to a saved title', () => {
  for (const mutate of [
    (doc: CodeWindowLayout) => { find(doc, 'base').name = 'TOTAL'; },
    (doc: CodeWindowLayout) => { find(doc, 'base').scriptIdentifier = 'channel'; },
    (doc: CodeWindowLayout) => { find(doc, 'channel').name = 'Elsewhere'; },
    (doc: CodeWindowLayout) => { find(doc, 'channel').scriptSource = 'SHOW "x"\nRENAME "Other"'; },
    (doc: CodeWindowLayout) => { find(doc, 'channel').scriptSource = 'SHOW CODE "Readout"'; },
    (doc: CodeWindowLayout) => { find(doc, 'channel').scriptSource = 'SHOW "x"\nUNKNOWN'; },
    (doc: CodeWindowLayout) => { find(doc, 'readout').scriptSource = 'SHOW CODE "TOTAL" IN WINDOW "other"'; },
    (doc: CodeWindowLayout) => {
      const item = find(doc, 'channel');
      item.type = 'action';
      delete item.nativeOrigin;
    },
    (doc: CodeWindowLayout) => {
      const link = open('state-text').nativeDraft!.links[0];
      link.to = find(doc, 'channel').nativeOrigin!.ref;
      doc.nativeDraft!.links.push(link);
    },
  ]) {
    const layout = open('document-output');
    mutate(layout);
    const state = resolveRecordingLayout(layout);
    for (const id of ['receiver', 'observe', 'readout'])
      expect(state.statuses.get(find(layout, id).id), String(mutate)).toMatchObject({ status: 'blocked' });
    expect(state.output.has(find(layout, 'readout').id)).toBe(false);
  }
});

it('does not silently retarget a CODE or CODE ID lookup during batch edits', () => {
  const doc = open('document-output');
  for (const expression of ['CODE', 'CODE ID']) {
    find(doc, 'readout').scriptSource = 'SHOW ' + expression + ' "East"';
    const csv = parseBatchRenameCsv(',Change\nside,West');
    if (!csv.ok) throw Error(csv.error);
    expect(previewBatchRename(doc, csv.value, 0)).toMatchObject({
      ok: false, error: expect.stringContaining('CODE'),
    });
  }
});

it('uses the same immutable title for manual and automatic labels when the output is different', () => {
  const doc = open('document-output');
  const receiver = find(doc, 'receiver');
  const code = find(doc, 'observe');
  receiver.scriptSource = 'RENAME #"readout"';
  code.scriptSource = '$v=BUTTON NAME "readout"\nIF (BUTTON #"observe" STATE=1, ADD LABEL $v WITH ID "x1")';
  const state = resolveRecordingLayout(doc);
  expect(state.output.get(find(doc, 'readout').id)).toBe('East attack play');
  expect(state.statuses.get(receiver.id)).toMatchObject({ effects: { rename: 'Readout' } });
  expect(state.statuses.get(code.id)).toMatchObject({
    effects: { activationRules: [{ label: { name: 'Readout' } }] },
  });
  find(doc, 'channel').scriptSource = 'SHOW CODE "Readout"';
  const cycle = resolveRecordingLayout(doc);
  for (const item of [receiver, code]) expect(cycle.unavailable.has(item.id)).toBe(true);
});

it('reads a named output without an identifier but requires a real ID for CODE ID', () => {
  const layout = open('document-output');
  const channel = find(layout, 'channel');
  delete channel.scriptIdentifier;
  const state = resolveRecordingLayout(layout);
  expect(state.output.get(find(layout, 'readout').id)).toBe('East attack play');
  expect(state.unavailable.has(find(layout, 'receiver').id)).toBe(true);
});

it('keeps final projections out of the output graph and invalidates a hidden branch atomically', () => {
  const layout = open('document-output');
  const summary = find(layout, 'summary');
  const source = find(layout, 'readout');
  const receiver = find(layout, 'receiver');
  const original = summary.scriptSource!;
  const press = [find(layout, 'base').id];
  const evaluate = (active: string[] = []) =>
    resolveRecordingLayout(layout, active).statuses.get(summary.id);
  // The true branch reads the output by ID. Even when idle the wrong
  // ID must invalidate the *whole* display, including its fill.
  source.scriptIdentifier = 'moved';
  expect(evaluate()?.status).not.toBe('resolved');
  expect(evaluate(press)?.status).not.toBe('resolved');
  source.scriptIdentifier = 'readout';
  expect(evaluate()?.status).toBe('resolved');
  receiver.scriptSource = 'RENAME BUTTON "summary"';
  expect(resolveRecordingLayout(layout, press).unavailable.has(receiver.id)).toBe(true);
  for (const extra of ['SHOW "second"', 'PUSH BUTTON DOWN', 'RENAME "Other"', 'UNKNOWN']) {
    summary.scriptSource = original + '\n' + extra;
    expect(evaluate(press)?.status, extra).not.toBe('resolved');
  }
  summary.scriptSource = original;
  summary.nativeOrigin!.scriptRegularExpression = true;
  expect(evaluate()?.status).not.toBe('resolved');
  summary.nativeOrigin!.scriptRegularExpression = false;
  expect(evaluate()?.status).toBe('resolved');
  layout.nativeDraft!.links.push({ ref: 999, from: summary.nativeOrigin!.ref,
    to: source.nativeOrigin!.ref, kind: 1, unresolved: false });
  expect(evaluate()?.status).not.toBe('resolved');
});

it('isolates inert SHOW relays from writers and rejects broken or cyclic display dependencies', () => {
  const layout = open('document-output');
  const relay = find(layout, 'relay');
  const token = find(layout, 'token');
  const press = [find(layout, 'base').id];
  const paint = () => resolveRecordingLayout(layout, press).statuses.get(token.id);
  find(layout, 'receiver').scriptSource = 'RENAME CODE "Relay"';
  expect(resolveRecordingLayout(layout, press).unavailable.has(find(layout, 'receiver').id)).toBe(true);
  for (const script of [
    'SHOW BUTTON "token"', 'SHOW @"relay"', 'SHOW CODE "Info"',
    'SHOW "literal"\nPUSH BUTTON DOWN', 'IF (BUTTON #"base" STATE=1, SHOW "active")',
  ]) {
    relay.scriptSource = script;
    expect(paint()?.status, script).not.toBe('resolved');
  }
  relay.scriptSource = 'SHOW "updated"';
  expect(paint()).toMatchObject({ effects: { presentation: { output: 'Identity/token/updated' } } });
  find(layout, 'summary').name = relay.name;
  expect(paint()?.status).not.toBe('resolved');
});
