import { parseReportFilter } from './reportFilter';
import { parsePhaseTitle } from './zoneLabel';
import { expect, it } from 'vitest';
import { readStateTerm } from './stateReferences';
import { windowGuard } from './windowCondition';
import { readPushProgram } from './pushProgram';
import { bindActivationLabels } from './activationLabel';

it.each([
  ['= 1', true],
  ['!= 0', true],
  ['>0', true],
  ['=0', false],
  ['!=1', false],
  ['< 1', false],
] as const)(
  'applies %s to direct, aliased and window states without widening triggers',
  (comparison, active) => {
    const ref = { by: 'id' as const, key: 'A' };
    const alias = new Map([['v', ref]]);
    const term = 'BUTTON #"A" STATE ' + comparison;
    for (const text of [term, '$v ' + comparison])
      expect(readStateTerm(text + ', SHOW "ok"', alias)?.term).toEqual({
        ...ref,
        recording: active,
      });
    const other = windowGuard(
      'IF(BUTTON "A" STATE IN WINDOW "W" ' +
        comparison +
        ' AND $v != 1, SHOW "x")',
      new Map([['v', { window: 'W', key: 'B' }]]),
    );
    expect(other?.condition.terms.map((t) => t.expected)).toEqual([
      active ? '1' : '0',
      '0',
    ]);
    for (const action of ['DOWN', 'UP', 'UP WITH DELAY 3']) {
      const program = readPushProgram(
        'IF(' + term + ', PUSH BUTTON ' + action + ')',
      );
      expect(program?.length === 1).toBe(active);
    }
    const script =
      '$word = "state != 0"\nIF(' +
      term +
      ', ADD LABEL "Group":$word WITH ID "stamp")';
    const label = bindActivationLabels(script, 'A', new Map(), new Map());
    if (active)
      expect(label).toMatchObject({
        ok: true,
        value: [{ label: { name: 'state != 0', group: 'Group' } }],
      });
    else expect(label?.ok).not.toBe(true);
  },
);

it('never treats malformed comparisons or impossible state as release', () => {
  for (const condition of [
    '!=2',
    '>1',
    '<0',
    '==1',
    '! =0',
    '>0.0',
    '>=1',
    '!= $v',
    '!= "1"',
  ]) {
    expect(
      readStateTerm('BUTTON "a" STATE ' + condition + ', EXIT', new Map()),
    ).toBeUndefined();
    expect(
      windowGuard(
        'IF(BUTTON "a" STATE IN WINDOW "w" ' + condition + ', EXIT)',
        new Map(),
      ),
    ).toBeUndefined();
  }
});

it('decodes complete filter and phase programs only with positive triggers', () => {
  const filter = [
    '$x = ""',
    'IF(BUTTON #"a" STATE != 0, $x = #"a")',
    'IF(BUTTON #"b" STATE > 0, $x = #"b")',
    'RENAME $x',
    'SHOW $x',
    'SHOW COUNT $x WHERE ROW = #"r"',
  ].join('\n');
  const phase = [
    '$x = COUNT "X" WHERE ROW = "Half"',
    '$y = COUNT "Y" WHERE ROW = "Half"',
    '$a = BUTTON NAME "A" + " " + $x',
    '$b = BUTTON NAME "B" + " " + $y',
    'IF(BUTTON #"A" STATE > 0, RENAME $a)',
    'IF(BUTTON #"B" STATE != 0, RENAME $b)',
  ].join('\n');
  const read = (id: string) => id.toUpperCase();
  expect(parseReportFilter(filter, read, read)).toEqual({
    row: 'R',
    choices: [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ],
  });
  const aliases = [
    '$rowKey = BUTTON NAME "r"',
    '$first = #"a"',
    filter
      .replace('= #"a"', '= $first')
      .replace('= #"b"', '= BUTTON NAME "b" ')
      .replace('= #"r"', '= $rowKey'),
  ].join('\n');
  expect(parseReportFilter(aliases, read, read)).toEqual(
    parseReportFilter(filter, read, read),
  );
  for (const invalid of [
    aliases.replace('= $first', '= $rowKey'),
    aliases.replace('= $rowKey', '= $unknown'),
    aliases.replace('= #"a"', '= #"b"'),
    aliases.replace('= $first', '= #"a"'),
    aliases.replaceAll('$first', '$X'),
    aliases + '\nPUSH BUTTON DOWN',
  ])
    expect(parseReportFilter(invalid, read, read)).toBeUndefined();
  expect(parsePhaseTitle(phase, 'Half')).toEqual([
    { id: 'A', label: 'X' },
    { id: 'B', label: 'Y' },
  ]);
  expect(
    parseReportFilter(filter.replace('!= 0', '!= 1'), read, read),
  ).toBeUndefined();
  expect(parsePhaseTitle(phase.replace('> 0', '< 1'), 'Half')).toBeUndefined();
});
