import { it, expect } from 'vitest';
import { parseMovieOutput } from './movieOutput';
import { parseInstanceCount, parsePassiveRowCount } from './instanceCount';

const titles = new Map([['a', 'Player name']]);
const set =
  '(label "-3" or label "+3" or label "-2" or label "+2") where row = $who';
const box = '$who = button name “a”\nshow count ' + set + '\nshow ' + set;
const play =
  '$x = "Right"\n$y = "Play"\n$z = "Offense"\n$q = $x AND $y WHERE ROW = $z\nSHOW $q\nSHOW COUNT $q';
it('binds a literal ID, unions labels in a row and keeps quoted operators opaque', () => {
  expect(parseMovieOutput(box, titles)).toEqual({
    kind: 'row',
    row: 'Player name',
    labels: { operator: 'or', left: '-3', right: '+3', more: ['-2', '+2'] },
  });
  expect(
    parseMovieOutput(box.replaceAll('+3', 'a OR b'), titles)?.labels,
  ).toMatchObject({ right: 'a OR b' });
  expect(parseInstanceCount(box)).toBeUndefined();
  expect(parseInstanceCount(play)).toBeUndefined();
});
it('supports paired SHOW before SHOW COUNT, two literal labels and one row', () => {
  expect(parseMovieOutput(play, titles)).toEqual({
    kind: 'row',
    row: 'Offense',
    labels: { operator: 'and', left: 'Right', right: 'Play' },
  });
});
it('rejects incomplete programs, different sets, extra effects, unknown IDs and ambiguous names', () => {
  for (const invalid of [
    box.replace('"+2"', '"x"'),
    box.replaceAll(' or ', ' and '),
    box.replaceAll('“a”', '“id”'),
    box + '\nEXIT',
    box.replaceAll('$who', '$THIS_BUTTON'),
    box.replaceAll('label ', ''),
    play.replace('SHOW $q', 'SHOW $x'),
    play.replace('AND $y', 'AND $x'),
    play.replace('$y =', '$X ='),
    play.replace('"Right"', 'BUTTON NAME "a"'),
    play.replace('SHOW COUNT', 'PUSH'),
    play + '\nshow $q',
  ])
    expect(parseMovieOutput(invalid, titles), invalid).toBeUndefined();
});

it('binds literal label sets to the same scoped movie without interpreting their contents', () => {
  const vars = '$t=LABEL "Segment"\n$v=LABEL "Mark"\n';
  const set = '$t AND $v WHERE ROW="Stage"';
  const program = vars + 'SHOW COUNT ' + set + '\nSHOW ' + set;
  expect(parseMovieOutput(program, titles)).toEqual({
    kind: 'row',
    row: 'Stage',
    labels: { left: 'Segment', operator: 'and', right: 'Mark' },
  });
  expect(parsePassiveRowCount(vars + 'SHOW COUNT ' + set)).toMatchObject({
    displayOnly: true,
    row: 'Stage',
    labels: { operator: 'and' },
  });
  for (const bad of [
    program.replace('Stage', 'Other'),
    program.replaceAll('$v WHERE', '$t WHERE'),
    program.replaceAll(' AND ', ' OR '),
    program.replace('$v=', '$T='),
    program + '\nEXIT',
  ])
    expect(parseMovieOutput(bad, titles)).toBeUndefined();
});
