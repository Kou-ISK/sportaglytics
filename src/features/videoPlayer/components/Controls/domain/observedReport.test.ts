import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { reconcileNativeDraft } from '../../../../../../electron/src/sportscodeWindow/reconcileNativeDraft';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { resolveRecordingLayout } from './nativeRecordingEdges';

function source() {
  const bytes = Buffer.from(
    readFileSync(
      'electron/src/sportscodeWindow/observed-report.synthetic.b64',
      'utf8',
    ),
    'base64',
  );
  return makeNativeDraft(bytes, 'Generated');
}

it('keeps row and choice identities across edits, direct reopen and Save As without arming the report', () => {
  const original = source();
  const saved = structuredClone(original);
  const row = saved.layout.buttons.find(
    (b) => b.scriptIdentifier === 'row_ref',
  )!;
  const choice = saved.layout.buttons.find(
    (b) => b.scriptIdentifier === 'option1',
  )!;
  row.name = 'Revised row';
  choice.name = 'Edited';
  saved.layout.buttons.find((b) => b.scriptIdentifier === 'tag_ref')!.name = 'Revised value';
  const id = saved.layout.buttons.find(
    (b) => b.scriptIdentifier === 'dynamic_filter',
  )!.id;
  const copy: unknown = JSON.parse(
    JSON.stringify(reconcileNativeDraft(original.layout, saved)),
  );
  if (!isCodeWindowFilePayload(copy)) throw Error('invalid copy');
  for (const doc of [original, saved, copy]) {
    const view = resolveRecordingLayout(doc.layout);
    const expected = doc === original ? 'Scrum' : 'Revised row';
    expect(view.filters?.get(id)).toMatchObject({ row: expected });
    expect(view.filters?.get(id)?.choices.map((c) => c.label)).toEqual([
      'Pass',
      doc === original ? 'Other' : 'Edited',
      'Absent',
    ]);
    expect(view.unavailable.has(choice.id)).toBe(true);
    expect(view.unavailable.has(id)).toBe(true);
    expect(
      view.reportOnly?.get(
        doc.layout.buttons.find((b) => b.name === 'Review')!.id,
      ),
    ).toMatchObject({ kind: 'row', row: expected });
    expect(view.metrics?.size).toBeGreaterThanOrEqual(2);
    const sheet = doc.layout.buttons.find((b) => b.name === 'Both sheets')!;
    expect(view.slices?.get(sheet.id)?.range).toMatchObject({
      kind: 'named',
      request: { row: expected, label: 'Pass' },
    });
    expect(view.unavailable.has(sheet.id)).toBe(true);
    const pair = doc.layout.buttons.find((b) => b.name === 'Paired sheets')!;
    expect(view.slices?.get(pair.id)?.range).toEqual({
      kind: 'named',
      request: {
        timelines: ['Away.SCTimeline', 'Home.SCTimeline'],
        row: expected,
        pairs: [{ group: 'Play', name: doc === original ? 'Pass' : 'Revised value' }],
      },
    });
    expect(view.unavailable.has(pair.id)).toBe(true);
    expect([...view.slices!.values()].map((s) => s.range.kind).sort()).toEqual([
      'filteredAll',
      'limit',
      'named',
      'named',
    ]);
  }
});

it.each([
  'mixed',
  'unknown',
  'invalid',
  'extra',
  'duplicate',
  'linked',
  'active',
] as const)('does not bind an unsafe report choice (%s)', (variant) => {
  const { layout } = source();
  const draft = layout.nativeDraft!;
  const choice = layout.buttons.find((b) => b.scriptIdentifier === 'option1')!;
  const origin = choice.nativeOrigin!;
  switch (variant) {
    case 'mixed':
      delete origin.scriptRegularExpression;
      break;
    case 'unknown':
      origin.scriptRegularExpression = true;
      break;
    case 'invalid':
      delete draft.windowOpacityRaw;
      break;
    case 'extra':
      draft.omittedWindowFields.push('unknown');
      break;
    case 'duplicate':
      layout.buttons.push({ ...choice, id: 'alias' });
      break;
    case 'linked':
      draft.links.push({
        ref: 404,
        from: origin.ref,
        to: origin.ref,
        kind: 1,
        unresolved: false,
      });
      break;
    case 'active':
      choice.scriptSource = 'PUSH BUTTON DOWN "Other"';
      break;
  }
  expect(resolveRecordingLayout(layout).filters?.size).toBe(0);
});

it('restores the original canvas only when the old document explicitly missed it', () => {
  const { layout } = source();
  const saved = structuredClone(layout);
  expect(layout.nativeDraft!.appearance?.fill).toBeDefined();
  delete saved.nativeDraft!.appearance;
  saved.nativeDraft!.omittedWindowFields.push('m_backgroundColor');
  const reopen = () =>
    JSON.parse(
      JSON.stringify(
        reconcileNativeDraft(layout, { version: 4, layout: saved }),
      ),
    ).layout.nativeDraft;
  expect(reopen().appearance).toEqual(layout.nativeDraft!.appearance);
  expect(reopen().omittedWindowFields).not.toContain('m_backgroundColor');
  saved.nativeDraft!.appearance = { fill: { r: 0, g: 0, b: 0, a: 0 } };
  expect(reopen().appearance).toEqual(saved.nativeDraft!.appearance);
  expect(reopen().omittedWindowFields).toContain('m_backgroundColor');
  delete saved.nativeDraft!.appearance;
  saved.id = 'another';
  expect(reopen().appearance).toBeUndefined();
});

it('does not silently change a range or duration to another ID or read an unsupported command mode', () => {
  for (const name of [
    'Share',
    'LastRow',
    'Pass graph',
    'Review',
    'Against passes',
  ]) {
    const { layout } = source();
    const target = layout.buttons.find((b) => b.name === name)!;
    target.nativeOrigin!.scriptRegularExpression = 'unreadable';
    const view = resolveRecordingLayout(layout);
    for (const map of [view.metrics, view.slices, view.reportOnly])
      expect(map?.has(target.id)).toBe(false);
  }
  const { layout } = source();
  layout.buttons.find(
    (b) => b.scriptIdentifier === 'row_ref',
  )!.nativeOrigin!.scriptRegularExpression = true;
  const view = resolveRecordingLayout(layout);
  expect(view.slices?.size).toBe(0);
  expect(
    view.metrics?.has(layout.buttons.find((b) => b.name === 'Share')!.id),
  ).toBe(false);
});

it('isolates complete literal report reads without granting a native press or accepting a partial program', () => {
  const { layout } = source();
  const target = layout.buttons.find((b) => b.name === 'Against passes')!;
  const read = () => {
    const view = resolveRecordingLayout(layout);
    expect(view.unavailable.has(target.id)).toBe(true);
    return view.reportOnly?.get(target.id);
  };
  expect(read()?.outputRule?.other).toBe('Pass');
  target.scriptSource = 'SHOW COUNT NOT "Pass" WHERE ROW = "Scrum"';
  expect(read()?.labels?.operator).toBe('not');
  target.scriptSource += '\nPUSH BUTTON DOWN #"row_ref"';
  expect(read()).toBeUndefined();
  target.scriptSource = 'SHOW COUNT "Won" AND NOT "Pass" WHERE ROW = "Scrum"';
  const direct = resolveRecordingLayout(layout);
  expect(direct.reportOnly?.has(target.id)).toBe(false);
  expect(direct.statuses.get(target.id)?.status).toBe('resolved');
  target.scriptSource = 'SHOW COUNT NOT "Pass" WHERE ROW = "Scrum"';
  layout.nativeDraft!.links.push({
    ref: 8000,
    from: target.nativeOrigin!.ref,
    to: layout.buttons[0].nativeOrigin!.ref,
    kind: 77,
    unresolved: true,
  });
  expect(read()).toBeUndefined();
});
