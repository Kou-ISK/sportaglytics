import { expect, it } from 'vitest';
import { parseInstanceCount } from './instanceCount';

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
