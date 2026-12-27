import { expect, it } from 'vitest';
import { evaluatePath, parseOutputPath, type OutputWindow } from './outputPath';

const term = (name: string) =>
  'BUTTON "' + name + '" STATE IN WINDOW "' + name + '"=1';
const [a, b, c] = ['A', 'B', 'C'].map(term);
const test = '(' + a + ' OR ' + b + ') AND ' + c;
const show = (guard: string, body = 'SHOW "Yes"') =>
  'IF (' + guard + ', ' + body + ')';
function source(values: string[]): OutputWindow {
  const all = values.map((value, i) => ({
    name: 'ABCA'[i],
    read: () => value,
  }));
  return { ...all[0], peers: all.slice(1) };
}
it('resolves each window before reducing explicit groups and never defaults an unknown input to off', () => {
  const lines = parseOutputPath(
    show(test, 'SHOW "Yes", SHOW "No"'),
    true,
    true,
  )!;
  for (let i = 0; i < 8; i++) {
    const values = [1, 2, 4].map((n) => (i & n ? '1' : '0'));
    expect(evaluatePath(lines, () => undefined, source(values))?.value).toBe(
      i & 3 && i & 4 ? 'Yes' : 'No',
    );
  }
  for (const values of [
    ['1', '0'],
    ['1', '', '1'],
    ['1', '0', '1', '1'],
  ])
    expect(
      evaluatePath(lines, () => undefined, source(values)),
    ).toBeUndefined();
});
it('compares all possible paths before allowing a second output and rejects implicit precedence', () => {
  const prefix = show(test) + '\n';
  const off = 'NOT (' + c + ')';
  expect(parseOutputPath(prefix + show(off), true, true)).toBeDefined();
  expect(
    parseOutputPath(prefix + show('NOT (' + a + ')'), true, true),
  ).toBeUndefined();
  for (const invalid of [
    a + ' OR ' + b + ' AND ' + c,
    '(' + a + ' OR ' + a + ')',
    test + ')',
    '(' + test,
    'NOT (' + test + ')',
    '('.repeat(10) + a + ')'.repeat(10),
  ])
    expect(parseOutputPath(show(invalid), true, true)).toBeUndefined();
});
