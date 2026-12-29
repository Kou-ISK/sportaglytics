import { describe, expect, it } from 'vitest';
import { parseInstanceCount, parsePassiveRowCount, parseReportSelection } from './instanceCount';

it('reads the complete front-timeline count expressions without evaluating text', () => {
  expect(parseInstanceCount('$n = COUNT instances\r\n\r\nshow $n')).toEqual({
    kind: 'all',
  });
  expect(
    parseInstanceCount('SHOW COUNT INSTANCES WHERE ROW = ($this_button)'),
  ).toEqual({ kind: 'self' });
  expect(
    parseInstanceCount('$n1=count instances where row="第 1 列"\rSHOW $n1'),
  ).toEqual({ kind: 'row', row: '第 1 列' });
});
it.each([
  'SHOW COUNT INSTANCES\nSHOW INSTANCES',
  'SHOW COUNT INSTANCES WHERE ROW = "A" OR ROW = "B"',
  'SHOW COUNT INSTANCES WHERE ROW = " "',
  'SHOW COUNT INSTANCES WHERE ROW = ($other)',
  'SHOW COUNT INSTANCES WHERE ROW = "A" + "B"',
  '$n = count instances\nshow $m',
  '$this_button = count instances\nSHOW $this_button',
  'IF (1, SHOW COUNT INSTANCES)',
  'SHOW COUNT INSTANCES' + ' '.repeat(16384),
  '\n'.repeat(128) + 'SHOW COUNT INSTANCES',
  'SHOW COUNT INSTANCES WHERE ROW = "' + 'a'.repeat(4097) + '"',
])('rejects unsupported or excessive input %#', (source) => {
  expect(parseInstanceCount(source)).toBeUndefined();
});

it('accepts a time literal only in a time comparison, preserving quoted names', () => {
  expect(
    parseInstanceCount('show count instances where start time > 00:01:02.45'),
  ).toEqual({
    kind: 'all',
    times: [{ field: 'startTime', comparison: '>', seconds: 62.45 }],
  });
  expect(
    parseInstanceCount(
      'SHOW COUNT "00:01:02.45" WHERE ROW = "01:02:03" AND END TIME <= 01:02:03',
    ),
  ).toEqual({
    kind: 'row',
    row: '01:02:03',
    labels: { left: '00:01:02.45' },
    times: [{ field: 'endTime', comparison: '<=', seconds: 3723 }],
  });
  for (const invalid of [
    '00:60:00',
    '00:00:60',
    '0:00:00',
    '-01:00:00',
    '00:02:03.',
    '00:00:01:02',
    '00:01:02.45 + 3',
  ]) {
    expect(
      parseInstanceCount('SHOW COUNT INSTANCES WHERE START TIME > ' + invalid),
    ).toBeUndefined();
  }
  expect(
    parseInstanceCount('SHOW COUNT INSTANCES WHERE ROW = 00:01:02'),
  ).toBeUndefined();
});

const names = {
  row: new Map([['row1', 'A " WHERE']]),
  label: new Map([['tag_1', 'a OR b']]),
};

it('binds ID names as literal data and preserves comparison boundaries', () => {
  expect(
    parseInstanceCount(
      '$n = count #"tag_1" and not "Penalty" where row != #"row1" and start time >= 61 and end time < 120.25\nshow $n',
      names,
    ),
  ).toEqual({
    kind: 'row',
    row: 'A " WHERE',
    exclude: true,
    labels: { left: 'a OR b', operator: 'and not', right: 'Penalty' },
    times: [
      { field: 'startTime', comparison: '>=', seconds: 61 },
      { field: 'endTime', comparison: '<', seconds: 120.25 },
    ],
  });
});

it('requires a full pair with the same set and a used alias for report evidence', () => {
  const paired =
    '$a = #"row1"\n$clips = #"tag_1" where row = $a and start time >= 61 and start time <= 120\nshow count $clips\nshow $clips';
  expect(parseInstanceCount(paired, names)).toBeUndefined();
  expect(parseReportSelection(paired, names)).toMatchObject({
    row: 'A " WHERE',
    labels: { left: 'a OR b' },
  });
  expect(
    parseReportSelection(
      '$q = "Goal" where row = "In Poss"\nSHOW COUNT $q\nSHOW $q',
      names,
    ),
  ).toEqual({ kind: 'row', row: 'In Poss', labels: { left: 'Goal' } });
  expect(
    parseReportSelection(
      'show count instances where row = "A"\nshow instances where row = "A"',
      names,
    ),
  ).toEqual({ kind: 'row', row: 'A' });
  for (const invalid of [
    paired.replace('show $clips', 'show $other'),
    paired.replace('$a and', '"unused" and'),
    paired.replace('tag_1', 'row1'),
    paired.replace('row1', 'unresolved'),
    paired.replace('tag_1', 'unresolved'),
    paired + '\nEXIT',
    'show count instances where row = "A"\nshow instances where row = "B"',
  ])
    expect(parseReportSelection(invalid, names)).toBeUndefined();
});

it.each([
  '"A" AND "B" OR "C"',
  '"A" AND NOT',
  '"A" OR NOT "B"',
  'instances where start time <= 9 and',
  'instances where row = "A" and row = "B"',
  '"A" where row = #"tag_1"',
  '#"row1" where row = "A"',
  'instances where start time > 1e3',
  'instances where start time = -3',
  'instances where end time = NaN',
  'instances where end time = 3 LIMIT 1',
  'instances where row = $unknown',
  'instances where row = "A"\nSHOW $extra',
])('never accepts a partial selection %#', (text) => {
  expect(parseInstanceCount('show count ' + text, names)).toBeUndefined();
});

it('preserves GROUP as an independent scene constraint, including a literal row', () => {
  const group = { name: 'team1', absent: false };
  expect(
    parseInstanceCount('show count instances where group = "team1"'),
  ).toEqual({ kind: 'all', group });
  expect(parseInstanceCount('show count "goal" where group = "team1"')).toEqual(
    { kind: 'all', group, labels: { left: 'goal' } },
  );
  expect(
    parseInstanceCount('show count "goal" where group != "team1"'),
  ).toEqual({
    kind: 'all',
    group: { ...group, absent: true },
    labels: { left: 'goal' },
  });
  expect(
    parseInstanceCount(
      'show count instances where group = "team1" and row = "Attack"',
    ),
  ).toEqual({ kind: 'row', row: 'Attack', group });
  expect(
    parseInstanceCount(
      '$n = COUNT "A AND B" WHERE GROUP = "組 = X" AND ROW = "One"\nSHOW $n',
    ),
  ).toEqual({
    kind: 'row',
    row: 'One',
    group: { name: '組 = X', absent: false },
    labels: { left: 'A AND B' },
  });
  for (const bad of [
    'instances where group != "team1"',
    '"goal" where group = " "',
    'instances where group = #"tag_1"',
    '"goal" where group = "team1" and group = "team2"',
    '"goal" where group = "team1" and row = ($this_button)',
    '"goal" where group = "team1" or row = "Attack"',
    '"goal" where group = "team1"\nRENAME "unused"',
  ])
    expect(parseInstanceCount('SHOW COUNT ' + bad, names)).toBeUndefined();
});

describe('saved button names in COUNT and paired selections', () => {
  const roster = {
    label: new Map([
      ['player1', 'A " OR'],
      ['player2', 'B'],
    ]),
    row: new Map([['goals', 'GOAL']]),
  };
  const declarations = '$player1 = #"player1"\n$player2 = #"player2"\n';
  const example =
    declarations +
    '$total = count $player1 OR $player2 where row = "GOAL"\nshow $total';
  const query = {
    kind: 'row',
    row: 'GOAL',
    labels: { left: 'A " OR', operator: 'or', right: 'B' },
  };
  it('uses the BUTTON NAME example 2 and keeps embedded syntax as label data', () => {
    expect(parseInstanceCount(example, roster)).toEqual(query);
    const bound = declarations + '$row = BUTTON NAME "goals"\n';
    const expression = '$player1 OR $player2 WHERE ROW = $row';
    expect(
      parseInstanceCount(bound + 'SHOW COUNT ' + expression, roster),
    ).toEqual(query);
    const pair =
      bound + '$clips = ' + expression + '\nSHOW COUNT $clips\nSHOW $clips';
    expect(parseReportSelection(pair, roster)).toEqual(query);
    expect(parseInstanceCount(pair, roster)).toBeUndefined();
    expect(
      parseReportSelection(pair.replace('SHOW $clips', 'SHOW $row'), roster),
    ).toBeUndefined();
  });
  it('requires the right role, a single definition, and complete consumption', () => {
    for (const source of [
      example.replace('#"player1"', '#"goals"'),
      example.replace('OR $player2', 'OR $player1'),
      example.replace('$player2 =', '$PLAYER1 ='),
      example.replace('$player2 =', '$TOTAL ='),
      example.replace('$player1 OR', '$unknown OR'),
      example.replace('#"player1"', '@"player1"'),
      example.replace('where row = "GOAL"', 'where row = $player1'),
      example + '\nEXIT',
      example + '\nSHOW "extra"',
    ])
      expect(parseInstanceCount(source, roster), source).toBeUndefined();
    expect(
      parseInstanceCount(example, {
        ...roster,
        aliasIds: new Set(['player2']),
      }),
    ).toBeUndefined();
  });
});

it('reads Hudl NOT and OR label set examples with no fallback to a state or scalar expression', () => {
  expect(parseInstanceCount('show count not "Block"')).toEqual({
    kind: 'all',
    labels: { operator: 'not', left: 'Block' },
  });
  expect(parseInstanceCount('$a = "Block" OR "Spike"\nshow count $a')).toEqual({
    kind: 'all',
    labels: { operator: 'or', left: 'Block', right: 'Spike' },
  });
  const query = '$a = "a" OR "b" OR "c" where row = "Test"\nshow count $a';
  const expected = {
    kind: 'row',
    row: 'Test',
    labels: { operator: 'or', left: 'a', right: 'b', more: ['c'] },
  };
  expect(parseInstanceCount(query)).toEqual(expected);
  expect(parseReportSelection(query + '\nSHOW $a', names)).toEqual(expected);
  expect(parseInstanceCount(query, names, false)).toBeUndefined();
  expect(
    parseReportSelection(query + '\nSHOW $a', names, false),
  ).toBeUndefined();
  for (const bad of [
    'SHOW COUNT "A" AND NOT "B" AND "C"',
    'SHOW COUNT "A" AND NOT "B" OR "C"',
    'SHOW COUNT "A" AND NOT "B" AND NOT BUTTON "C" STATE',
    'SHOW COUNT NOT BUTTON "x" STATE',
    'SHOW COUNT NOT "a" OR "b"',
    'SHOW COUNT NOT "a" WHERE GROUP="X"',
    'SHOW COUNT NOT #"tag_1"',
    'SHOW COUNT "a" OR "b" AND "c"',
    'SHOW COUNT ' + Array(17).fill('"A"').join(' OR '),
    '$x="a"\nSHOW COUNT $x',
    query.replace('OR "c"', 'OR $a'),
    query.replace('count $a', 'count $z'),
    query.replaceAll('$a', '$button_id'),
    query + '\nUNKNOWN',
  ])
    expect(parseInstanceCount(bad, names), bad).toBeUndefined();
});

it('pairs front timeline video with the same explicit group, label or time set', () => {
  for (const expression of [
    'instances where group = "Side"',
    '"Pass" where group = "Side" and row = "A"',
    'NOT "Lost"',
    '"Accepted" AND NOT "Void" AND NOT "Review"',
    'instances where start time >= 2',
  ]) {
    const source =
      '$clips = ' + expression + '\nSHOW COUNT $clips\nSHOW $clips';
    const result = parseReportSelection(source, names);
    expect(result).toBeDefined();
    expect(result).toEqual(
      parseInstanceCount('SHOW COUNT ' + expression, names),
    );
    expect(parseReportSelection(source, names, false)).toBeUndefined();
    expect(
      parseReportSelection(source.replace('SHOW $clips', 'SHOW $other'), names),
    ).toBeUndefined();
  }
});

it.each([
  '"GOAL" WHERE ROW != "Messi"',
  '"GOAL" AND "FREE KICK" WHERE ROW = "Messi"',
  '"GOAL" OR "FREE KICK" WHERE ROW != "Messi"',
  '"GOAL" AND NOT "FREE KICK" WHERE ROW = "Messi"',
  '"GOAL" AND NOT "FREE KICK" AND NOT "VOID" WHERE GROUP = "Team" AND ROW != "Messi"',
  '"GOAL" OR "ASSIST" WHERE GROUP != "Review" AND ROW != "Messi"',
  'INSTANCES WHERE GROUP = "Team" AND ROW != "Messi"',
])('keeps the entire literal COUNT filter in both paired movie forms: %s', (query) => {
  const plain = 'SHOW COUNT ' + query;
  const assigned = '$clips = ' + query + '\nSHOW COUNT $clips';
  const direct = plain + '\nSHOW ' + query;
  const expected = parseInstanceCount(plain);
  expect(expected).toMatchObject({ kind: 'row', row: 'Messi' });
  expect(parseInstanceCount(assigned)).toEqual(expected);
  expect(parseReportSelection(direct, names)).toEqual(expected);
  expect(parseReportSelection(assigned + '\nSHOW $clips', names)).toEqual(expected);
  expect(parseReportSelection(direct, names, false)).toBeUndefined();
  expect(parseReportSelection(direct.replace('Messi', 'Other'), names)).toBeUndefined();
});

it('does not guess the precedence or binding of an unknown GROUP expression', () => {
  for (const query of [
    '"Goal" AND NOT "Void" OR "Lost" WHERE GROUP="G"',
    '"Goal" AND NOT #"tag_1" WHERE GROUP="G"',
    '"Goal" WHERE GROUP="G" AND ROW != #"row1"',
    '"Goal" WHERE GROUP="G" AND ROW != "A" AND ROW != "B"',
    '"Goal" WHERE GROUP="G" AND ROW != ($THIS_BUTTON)',
    '"Goal" WHERE GROUP="G" AND ROW != ""',
    '"Goal" WHERE GROUP="G" AND ROW != "A" LIMIT 1',
  ]) {
    const plain = 'SHOW COUNT ' + query;
    expect(parseInstanceCount(plain, names), query).toBeUndefined();
    expect(parseReportSelection(plain + '\nSHOW ' + query, names), query).toBeUndefined();
  }
  const query = '"Goal" AND NOT "Void" WHERE GROUP="G" AND ROW != "A"';
  expect(parseInstanceCount('SHOW COUNT ' + query, names, false)).toBeUndefined();
  expect(parseInstanceCount('$x = ' + query + '\nSHOW COUNT $x', names, false)).toBeUndefined();
});

it('keeps the documented RANGE lower bound on the passive count surface',()=>{
  const query='count instances where range > 20';
  const expected={kind:'all',displayOnly:true,times:[{field:'startTime',comparison:'>',seconds:20}]};
  expect(parsePassiveRowCount('SHOW '+query)).toEqual(expected);
  expect(parsePassiveRowCount('$n='+query+'\nSHOW $n')).toEqual(expected);
  expect(parseInstanceCount('SHOW '+query)).toBeUndefined();
  for(const other of ['>= 20','< 20','> -1','> 20 AND ROW="A"','> 20\nshow instances'])
    expect(parsePassiveRowCount('SHOW '+query.replace('> 20',other))).toBeUndefined();
});
