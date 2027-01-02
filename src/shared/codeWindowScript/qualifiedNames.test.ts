import { expect, it } from 'vitest';
import { parsePassiveRowCount, parseReportSelection } from './instanceCount';
import { parseReportSlice } from './reportSlice';
import { parseReportMetric } from './reportMetric';
import { parseReportChart } from './reportChart';

const ids = {
  row: new Map([['code', 'Set']]),
  label: new Map([
    ['tag', 'Won'],
    ['phase', 'Early'],
  ]),
  aliasIds: new Set(['code', 'tag', 'phase']),
};
const names = '$r=BUTTON NAME "code"\n$x=#"tag"\n';
const qualified = '"Result":$x WHERE ROW=$r';
const query = {
  kind: 'row',
  row: 'Set',
  group: { name: 'Result', value: 'Won', absent: false },
};
const chart =
  names +
  '$set=' +
  qualified +
  '\nCHART(COUNT $set,"Wins",COLOR (100,0,0),$set)';
const ratio =
  names +
  '$a=COUNT ' +
  qualified +
  '\n$b=COUNT INSTANCES WHERE ROW=$r\n$p=$a/$b\nSHOW $p*100';
const from =
  names + '$n=COUNT "Result":$x FROM "One", "Two" WHERE ROW=$r\nSHOW $n';
const paired = names + '$set=' + qualified + '\nSHOW COUNT $set\nSHOW $set';

it('binds rows and values in their respective roles across readouts, rates and linked graphs', () => {
  expect(parsePassiveRowCount(names + 'SHOW COUNT ' + qualified, ids)).toEqual({
    ...query,
    displayOnly: true,
  });
  expect(parseReportSelection(paired, ids)).toEqual(query);
  expect(parseReportMetric(ratio, ids)?.operations).toMatchObject([
    { kind: 'measure', query },
    { kind: 'measure', query: { kind: 'row', row: 'Set' } },
    { kind: 'divide' },
    { kind: 'percent' },
  ]);
  expect(parseReportChart(chart, undefined, ids)).toMatchObject({
    operations: [{ kind: 'measure', query }],
    chart: [{ name: 'Wins', index: 0 }],
  });
  expect(parseReportSlice(from, ids)?.range).toEqual({
    kind: 'named',
    request: {
      timelines: ['One', 'Two'],
      row: 'Set',
      pairs: [{ group: 'Result', name: 'Won' }],
    },
  });
  const combined = from
    .replace('"One", "Two"', 'ALL TIMELINES')
    .replace(' FROM', ' AND "Period":#"phase" FROM');
  expect(parseReportSlice(combined, ids)?.range).toEqual({
    kind: 'filteredAll',
    selection: {
      row: 'Set',
      pairs: [
        { group: 'Result', name: 'Won' },
        { group: 'Period', name: 'Early' },
      ],
    },
  });
  const both = '"Result":#"tag" AND "Period":#"phase" WHERE ROW=#"code"';
  expect(
    parseReportSelection('SHOW COUNT ' + both + '\nSHOW ' + both, ids),
  ).toEqual({
    kind: 'row',
    row: 'Set',
    tally: {
      kind: 'intersection',
      pairs: [
        { group: 'Result', name: 'Won' },
        { group: 'Period', name: 'Early' },
      ],
    },
  });
});
it('treats a changed title as a value and never as a timeline or command', () => {
  const title = 'Left FROM Injected';
  expect(parseReportSlice(from, {
    ...ids, label: new Map([['tag', 'Left" FROM "Injected']]),
  })).toBeUndefined();
  expect(
    parseReportSlice(from, { ...ids, label: new Map([['tag', title]]) })?.range,
  ).toMatchObject({
    kind: 'named',
    request: {
      timelines: ['One', 'Two'],
      pairs: [{ group: 'Result', name: title }],
    },
  });
  expect(parseReportSlice(from.replace('"One"', '$x'), ids)).toBeUndefined();
  expect(
    parseReportSelection(
      paired.replace('$x WHERE', '$x AND "Result":"Lost" WHERE'),
      ids,
    ),
  ).toBeUndefined();
  expect(
    parseReportSelection(paired.replace('SHOW $set', 'SHOW $x'), ids),
  ).toBeUndefined();
  expect(parseReportMetric(ratio.replace('$a=', '$R='), ids)).toBeUndefined();
  expect(parseReportMetric(ratio, ids, true, false)).toBeUndefined();
});
it('rejects unresolved, ineligible, conflicting or unused bindings on all surfaces', () => {
  for (const input of [
    { ...ids, aliasIds: new Set(['code']) },
    {
      ...ids,
      row: new Map([
        ['code', 'Set'],
        ['tag', 'Won'],
      ]),
    },
    { ...ids, label: new Map([['tag', ' ']]) },
    { ...ids, label: new Map([['tag', 'value\nSHOW 1']]) },
    { ...ids, label: new Map([['tag', 'x'.repeat(8192)]]) },
    { ...ids, label: new Map([['wrong', 'Won']]) },
  ]) {
    expect(parseReportSelection(paired, input)).toBeUndefined();
    expect(parseReportChart(chart, undefined, input)).toBeUndefined();
    expect(parseReportSlice(from, input)).toBeUndefined();
    expect(parseReportMetric(ratio, input)).toBeUndefined();
  }
  const unused = '$other=#"phase"\n';
  expect(parseReportSelection(unused + paired, ids)).toBeUndefined();
  expect(parseReportChart(unused + chart, undefined, ids)).toBeUndefined();
  expect(parseReportMetric(unused + ratio, ids)).toBeUndefined();
  expect(parseReportSlice(unused + from, ids)).toBeUndefined();
});

it('keeps the phase on the same scene and refuses to drop it for a named timeline request', () => {
  const phase = paired.replace('$x WHERE', '$x AND #"phase" WHERE');
  expect(parseReportSelection(phase, ids)).toEqual({...query,labels:{left:'Early'}});
  expect(parseReportSlice(from.replace('$x FROM', '$x AND #"phase" FROM'),ids)).toBeUndefined();
  expect(parseReportSlice(phase.split('\nSHOW')[0]+' LIMIT -1,1\nSHOW STRING($set, "Result")',ids)?.query)
    .toEqual({...query,labels:{left:'Early'}});
});
