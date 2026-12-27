import { it, expect } from 'vitest';
import { parseReportSlice } from './reportSlice';
import { parseInstanceCount } from './instanceCount';
const names = {
  row: new Map([['code', 'Variable']]),
  label: new Map([['tag', 'Shot']]),
};
const read = (s: string) => parseReportSlice(s, names);

it('recognizes the bounded Hudl row, label and index forms only for Report', () => {
  for (const text of [
    '$t = LENGTH INSTANCE[2]\nSHOW $t',
    '$x = LENGTH INSTANCES[-3]\nSHOW $x',
    '$var = instances limit 4, 2\nshow count $var',
    "$lastinstance = instances where row = #'code' limit -1,-1\nshow $lastinstance",
    '$var1 = #"tag" where row = #"code" limit 4\r\nshow count $var1\nshow $var1',
  ]) {
    expect(read(text)).toBeDefined();
    expect(parseInstanceCount(text, names)).toBeUndefined();
  }
  expect(
    read('$q = "LIMIT 2" where row = "A" limit 2\nshow $q')?.query.labels?.left,
  ).toBe('LIMIT 2');
});

it.each(['0', '1.0', '-0', '1+1', '99999999999999999999', '2] + INSTANCE[3'])(
  'rejects unsafe or unsupported index %s',
  (item) => {
    expect(read('$t = LENGTH INSTANCE[' + item + ']\nSHOW $t')).toBeUndefined();
  },
);
it.each([
  'instances limit -2,-2',
  'instances limit -1,-1',
  'instances limit 1,-1',
  'instances limit 0',
  'instances limit 0,0',
  'instances limit 2 extra',
  'instances limit 2.3',
  'instances limit 1,2,3',
  'instances limit 9999999999999999999',
  'instances where row = #"missing" limit 2',
  'instances where row = "A" limit 2\nRENAME "X"',
  'instances limit 2\nSHOW $wrong',
  'instances where row = "A LIMIT 5"',
  '"Shot" where row = "A" limit 2\nSHOW COUNT $wrong',
])('rejects unknown or partial program %#', (input) => {
  expect(read('$v = ' + input + '\nSHOW $v')).toBeUndefined();
});

it('reads the complete INDEX OF command, restricting the unbounded LIMIT to that operation', () => {
  expect(
    read('show index of "LIMIT" in instances where row = "A" limit 1,-1'),
  ).toEqual({
    query: { kind: 'row', row: 'A' },
    range: { kind: 'firstLabel', label: 'LIMIT', offset: 1 },
  });
  expect(
    read(
      '$x = INDEX OF #"tag" IN INSTANCES WHERE ROW = #"code" LIMIT 2,4\nSHOW $x',
    ),
  ).toEqual({
    query: { kind: 'row', row: 'Variable' },
    range: { kind: 'firstLabel', label: 'Shot', offset: 2, take: 4 },
  });
  for (const s of [
    'SHOW INDEX OF #"unknown" IN INSTANCES',
    'SHOW INDEX OF "two" IN "other"',
    'SHOW INDEX OF "A" IN INSTANCES LIMIT -1,-1',
    'SHOW INDEX OF "A" IN INSTANCES LIMIT 1,-2',
    'SHOW INDEX OF "A" IN INSTANCES LIMIT 0',
    'SHOW INDEX OF "A" IN INSTANCES LIMIT 9007199254740991,2',
    '$x=INDEX OF "A" IN INSTANCES\nSHOW $other',
    'SHOW INDEX OF "A" IN INSTANCES\nPUSH BUTTON DOWN "X"',
  ])
    expect(read(s), s).toBeUndefined();
  expect(
    parseReportSlice('show index of "X" in instances', names, false),
  ).toBeUndefined();
});

it('scopes literal and bound outputs to the same guarded rows and rejects extra effects', () => {
  const expr = 'COUNT "Stage":"Middle" FROM ALL TIMELINES WHERE ROW="Play"';
  const source = '$n=' + expr + '\nIF ("One" OPEN, SHOW $n)';
  expect(read(source)?.range).toEqual({
    kind:'filteredAll', selection:{row:'Play',pairs:[{group:'Stage',name:'Middle'}]}, whenOpen:'One',
  });
  expect(read(source)).toEqual(read('IF ("One" OPEN, SHOW ' + expr + ')'));
  expect(read(source.replace('ALL TIMELINES','"ALL TIMELINES"'))?.range)
    .toMatchObject({kind:'named',request:{timelines:['ALL TIMELINES']}});
  expect(read('SHOW COUNT "Won" FROM ALL TIMELINES WHERE ROW="Entry"')?.range)
    .toEqual({kind:'filteredAll',selection:{label:'Won',row:'Entry'}});
  for (const wrong of [
    source.replace('SHOW $n','SHOW $x'),source.replace('SHOW $n','SHOW $n, EXIT'),
    source.replace('One',' '),source.replace('TIMELINES','TIMELINES, "Other"'),
    source.replace('COUNT','SHOW COUNT'),source.replace('Middle',''),source+'\nEXIT',
  ]) expect(read(wrong)).toBeUndefined();
  expect(parseReportSlice(source,names,false)).toBeUndefined();
});
