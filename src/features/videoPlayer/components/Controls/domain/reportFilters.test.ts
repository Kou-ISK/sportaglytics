import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { parseReportChart } from '../../../../../shared/codeWindowScript/reportChart';
import { projectLinkedLabels } from './linkedLabelWindow';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { resolveRecordingLayout } from './nativeRecordingEdges';
import { filterEvidence } from './reportFilters';

function archive() {
  const bytes = Buffer.from(
    readFileSync(
      'electron/src/sportscodeWindow/filter-labels.synthetic.b64',
      'utf8',
    ),
    'base64',
  );
  const saved = JSON.stringify(makeNativeDraft(bytes, 'Test'));
  const reopened: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(reopened)) throw Error('archive');
  return reopened.layout;
}
const base = { x: 0, y: 0, width: 80, height: 30 };
const make = (): CodeWindowLayout => ({
  name: 'Switches',
  id: 'w',
  canvasWidth: 300,
  canvasHeight: 200,
  buttons: ['A', 'B', 'C'].map((name) => ({
    ...base,
    type: 'toggle',
    name,
    id: name,
    scriptIdentifier: name,
  })),
  buttonLinks: [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'A'],
  ].map(([fromButtonId, toButtonId], i) => ({
    type: 'exclusive',
    id: String(i),
    fromButtonId,
    toButtonId,
  })),
});
it('projects the complete filter program on reopen without executing any of its roles', () => {
  const doc = archive();
  const before = JSON.stringify(doc);
  const view = resolveRecordingLayout(doc);
  const id = doc.buttons.find(
    (b) => b.scriptIdentifier === 'dynamic_filter',
  )!.id;
  const filter = view.filters!.get(id)!;
  expect(filter).toEqual({
    row: 'Scrum',
    choices: ['Pass', 'Other', 'Absent'].map((label, i) => ({
      id: 'option' + i,
      label,
    })),
  });
  for (const b of doc.buttons.filter(
    (b) => b.id === id || b.scriptIdentifier?.startsWith('option'),
  ))
    expect(view.unavailable.has(b.id)).toBe(true);
  const row = {
    id: '1',
    actionName: 'Scrum',
    memo: '',
    startTime: 2,
    endTime: 3,
    labels: [
      { group: 'a', name: 'Pass' },
      { group: 'b', name: 'Pass' },
    ],
  };
  const data = [row, { ...row, id: '2', actionName: 'Next' }];
  expect(filterEvidence(id, filter, 'option0', data)).toMatchObject({
    row: { count: 1 },
    movie: { count: 2 },
    occurrences: 2,
  });
  expect(filterEvidence(id, filter, 'option2', data)).toMatchObject({
    row: { count: 0 },
    movie: { count: 0 },
    occurrences: 0,
  });
  expect(filterEvidence(id, filter, 'missing', data)).toBeUndefined();
  expect(JSON.stringify(doc)).toBe(before);
});
it('rejects mismatched assignments, unknown effects, foreign inputs, missing endpoints and ambiguous names', () => {
  const doc = archive();
  const target = doc.buttons.find(
    (b) => b.scriptIdentifier === 'dynamic_filter',
  )!;
  const source = target.scriptSource!;
  const first = doc.buttons.find((b) => b.scriptIdentifier === 'option0')!;
  for (const script of [
    source + '\nPUSH BUTTON DOWN "foreign"',
    source.replace('option1', 'option2'),
    source.replace('rename $choice', 'rename $other'),
    source.replace('row_ref', 'option1'),
  ]) {
    target.scriptSource = script;
    expect(resolveRecordingLayout(doc).filters?.size).toBe(0);
  }
  target.scriptSource = source;
  first.name = 'Other';
  expect(resolveRecordingLayout(doc).filters?.size).toBe(0);
  first.name = 'Pass';
  doc.buttons.push({ ...first, id: 'ambiguous' });
  expect(resolveRecordingLayout(doc).filters?.size).toBe(0);
  doc.buttons.pop();
  doc.nativeDraft!.omittedButtonFields.push('incomplete');
  expect(resolveRecordingLayout(doc).filters?.size).toBe(0);
  doc.nativeDraft!.omittedButtonFields.pop();
  doc.nativeDraft!.omittedLinkFields.push('unresolved');
  expect(resolveRecordingLayout(doc).filters?.size).toBe(0);
});
it('checks the complete local exclusion graph and never uses it as a code or imported reference', () => {
  const doc = make();
  doc.buttons.push(
    {
      ...base,
      id: 'code',
      type: 'action',
      name: 'Scope',
      scriptIdentifier: 'scope',
    },
    {
      ...base,
      id: 'filter',
      type: 'action',
      name: 'Query',
      scriptSource: `$v = ""
 IF (button #'A' state = 1, $v = #'A')
 IF (button #'C' state = 1, $v = #'C')
 rename $v
 show $v
 show count $v where row = #"scope"`,
    },
  );
  expect(resolveRecordingLayout(doc).filters?.size).toBe(1);
  doc.buttonLinks?.pop();
  expect(resolveRecordingLayout(doc).filters?.size).toBe(0);
  doc.buttonLinks!.push({
    id: 'bad',
    type: 'activate',
    fromButtonId: 'A',
    toButtonId: 'code',
  });
  for (const id of ['A', 'B', 'C'])
    expect(resolveRecordingLayout(doc).unavailable.has(id)).toBe(true);
});
it('uses only the selected peer and never a stale value or a native/local mixture', () => {
  const doc = make();
  const labels: CodeWindowLayout = {
    ...doc,
    name: 'Other',
    buttonLinks: [],
    buttons: [
      {
        ...base,
        id: 'x',
        type: 'label',
        name: 'Group',
        labelValue: 'Old',
        scriptSource:
          'IF (BUTTON "A" STATE IN WINDOW "Switches" = 1, RENAME "Next")',
      },
    ],
  };
  const view = () => projectLinkedLabels(doc, labels, ['A'])!;
  expect(view().layout?.buttons[0].labelValue).toBe('Next');
  expect(view().unavailable.has('x')).toBe(false);
  expect(projectLinkedLabels(doc, labels, ['B'])?.unavailable.has('x')).toBe(
    true,
  );
  expect(projectLinkedLabels(archive(), labels, [])).toBeUndefined();
  expect(projectLinkedLabels(doc, archive(), [])).toBeUndefined();
  doc.buttons[1].name = 'A';
  expect(view().unavailable.has('x')).toBe(true);
});
it('binds grouped CHART series in display order and enables direct movie only with the same explicit operand', () => {
  const script = `$a = instances where row = "One"
 $b = instances where row = "Two"
 chart (count $b, "B", color (0,0,0), $b)
 chart (count $a, "A", color (10,10,10))`;
  const model = parseReportChart(script);
  expect(model?.chart?.map((p) => p.linked)).toEqual([true, undefined]);
  expect(
    model?.operations.map((op) => op.kind === 'measure' && op.query.row),
  ).toEqual(['Two', 'One']);
  expect(parseReportChart(script.replace(', $b)', ', $a)'))).toBeUndefined();
  expect(
    parseReportChart(script + '\n$c = instances where row = "Three"'),
  ).toBeUndefined();
});
