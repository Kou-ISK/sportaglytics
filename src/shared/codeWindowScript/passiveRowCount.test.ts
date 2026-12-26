import { expect, it } from 'vitest';
import { parsePassiveRowCount as read } from './instanceCount';

const script = '$item = "Goal"\n$row = "A"\n$n = COUNT $item WHERE ROW = $row\nSHOW $n';

it('binds roles by use, keeping quoted syntax and reserved-looking values as plain data', () => {
  const rows = script.split('\n');
  const expected = { kind: 'row', row: 'A', labels: { left: 'Goal' }, displayOnly: true };
  expect(read(script)).toEqual(expected);
  expect(read([rows[1],rows[0],rows[2],rows[3]].join('\r\n'))).toEqual(expected);
  expect(read(script.replace('Goal', 'WHERE ROW = $THIS_BUTTON'))?.labels)
    .toEqual({left:'WHERE ROW = $THIS_BUTTON'});
  expect(read('show count instances where row="3"')).toEqual({ kind:'row',row:'3',displayOnly:true });
  expect(read('$line2 = "A"\n $q1 = count instances where row=$line2\nshow $q1'))
    .toEqual({kind:'row',row:'A',displayOnly:true});
});

it.each([
  script + '\nPUSH BUTTON UP', script + '\nSHOW $n', script.replace('SHOW $n','SHOW $item'),
  script.replaceAll('$item','$row'), script.replaceAll('$n','$ROW'),
  script.replaceAll('$row','$BUTTON_ID'), script.replaceAll('$n','$this_button'),
  script.replace('$item =','$other ='), script.replace('COUNT $item','COUNT $missing'),
  script.replace('COUNT $item','COUNT INSTANCES'), script.replace('$item =','$ITEM ='),
  script.replace('Goal',' '), script.replace('"Goal"', '#"Goal"'), script.replace('"Goal"', '"G"+"oal"'),
  script.replace('= $row','!= $row'), script.replace('"A"','"A" OR "B"'),
  'SHOW COUNT INSTANCES WHERE ROW = #"source"', 'SHOW COUNT INSTANCES WHERE ROW != "A"',
  'SHOW COUNT INSTANCES WHERE ROW = 1','SHOW COUNT INSTANCES WHERE ROW = "A" AND END TIME > 1',
  'SHOW COUNT INSTANCES WHERE ROW = "A"\nSHOW INSTANCES WHERE ROW = "A"',
])('rejects uncertain passive programs %#', source => expect(read(source)).toBeUndefined());

it('accepts a literal multiplicity only for a complete display query', () => {
  const expression = 'COUNT INSTANCES ("Pivot" = 2) WHERE ROW = "Set"';
  const result = { kind: 'row', row: 'Set', labels: { left: 'Pivot', frequency: { comparison: '=', times: 2 } }, displayOnly: true };
  expect(read('SHOW ' + expression)).toEqual(result);
  expect(read('$n=' + expression + '\r\nSHOW $n')).toEqual(result);
  for (const n of ['0', '-1', '1.2', '9007199254740992', '$var', '2 OR 3']) {
    expect(read('SHOW ' + expression.replace('= 2', '= ' + n))).toBeUndefined();
  }
  expect(read('$n=' + expression + '\nSHOW $other')).toBeUndefined();
  expect(read('SHOW ' + expression + '\nPUSH BUTTON UP')).toBeUndefined();
  expect(read('SHOW ' + expression.replace('"Pivot"', '#"Pivot"'))).toBeUndefined();
  expect(read('SHOW ' + expression.replace('= 2', '!= 2'))).toBeUndefined();
});

it('keeps a required label inside an instance predicate and consumes all instructions', () => {
  const source = 'SHOW COUNT INSTANCES ("Cross" < 4 AND "Goal") WHERE ROW = "Build"';
  expect(read(source)?.labels).toEqual({
    left: 'Cross', frequency: {comparison:'<', times:4, requires:'Goal'},
  });
  for (const bad of [' OR "Goal"', ' AND $missing', ' AND "Goal" AND "X"', ' AND " "']) {
    expect(read(source.replace(' AND "Goal"',bad))).toBeUndefined();
  }
  expect(read(source + '\nOPEN "A"')).toBeUndefined();
});
