import { expect, it } from 'vitest';
import { parseInstanceCount as parse } from './instanceCount';

const comparison = [
  '$miss = count "Miss" where row = "SHOT"',
  '$made = count "Made" where row = "SHOT"',
  'show $made',
  'IF($made > $miss, output color (0,100,0), output color (100,0,0))',
].join('\n');

it('recognizes label collections, including an assigned set without creating a variable environment', () => {
  const all = { kind: 'all', tally: { kind: 'occurrences' } };
  expect(parse('$var=count labels\nshow $var')).toEqual(all);
  expect(parse('show count labels in instances limit 1, 1')).toEqual({
    kind: 'all',
    tally: { kind: 'occurrences', limit: { offset: 1, take: 1 } },
  });
  expect(parse('show count label "a" in instances limit 1')).toEqual({
    kind: 'all',
    tally: { kind: 'occurrences', name: 'a', limit: { offset: 0, take: 1 } },
  });
  expect(parse('SHOW COUNT LABEL "a" WHERE ROW = "Offense"')).toEqual({
    kind: 'row',
    row: 'Offense',
    tally: { kind: 'occurrences', name: 'a' },
  });
  expect(
    parse(
      '$var = labels in instances where row = "Test Row 2"\nshow count $var',
    ),
  ).toEqual({ ...all, kind: 'row', row: 'Test Row 2' });
  expect(parse('SHOW COUNT "x"."y"')).toEqual({
    kind: 'all',
    tally: { kind: 'pair', group: 'x', name: 'y' },
  });
  expect(parse(comparison)).toEqual({
    kind: 'row',
    row: 'SHOT',
    labels: { left: 'Made' },
    outputRule: { other: 'Miss', above: '#00ff00', otherwise: '#ff0000' },
  });
});
it.each([
  '$var=labels\nshow count $unknown',
  'SHOW COUNT LABEL ""',
  'SHOW COUNT LABELS LIMIT 1',
  'SHOW COUNT LABEL "x" IN INSTANCES LIMIT 0',
  'SHOW COUNT LABELS IN INSTANCES LIMIT 1,9007199254740991',
  'SHOW COUNT LABELS IN INSTANCES LIMIT -1',
  'SHOW COUNT "x"."a" OR "y"',
  'SHOW COUNT INSTANCES WHERE (LABEL_IN_GROUP "A" > 5 AND LABEL_IN_GROUP "B" < 7)',
  'SHOW COUNT INSTANCES WHERE (LABEL_IN_GROUP "A" >= 0.00000000000000001)',
  comparison.replace('100,0,0', '101,0,0'),
  comparison.replace('> $miss', '> $made'),
  comparison.replace('SHOT', 'Other'),
  comparison.replaceAll('$made', '$miss'),
  comparison.replace('show $made', 'show $miss'),
  comparison.replace('output color', 'SEND'),
  comparison + '\nEXIT',
  'SHOW COUNT LABELS\nOPEN "elsewhere"',
])('rejects the complete ambiguous or unsupported program %s', (program) =>
  expect(parse(program)).toBeUndefined(),
);
