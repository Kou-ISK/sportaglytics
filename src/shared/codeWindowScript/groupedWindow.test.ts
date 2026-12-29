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

it('binds the two polarities of a shared window selector once, including across a state alias', () => {
  const selector = '$pick=BUTTON "A" STATE IN WINDOW "A"\n';
  const branch = '($pick=1 AND ' + b + ') OR (NOT (' + a + ') AND ' + c + ')';
  const lines = parseOutputPath(
    selector + show(branch, 'SHOW "yes", SHOW "no"'),
    true,
    true,
  )!;
  for (let i = 0; i < 8; i++) {
    const values = [1, 2, 4].map((n) => (i & n ? '1' : '0'));
    const inputs = source(values);
    let reads = 0;
    inputs.read = () => {
      reads++;
      return values[0];
    };
    expect(evaluatePath(lines, () => undefined, inputs)?.value).toBe(
      i & (i & 1 ? 2 : 4) ? 'yes' : 'no',
    );
    expect(reads).toBe(1); // declaration and guard share one evaluation
  }
  for (const values of [
    ['1', '1'],
    ['0', '0', '1', '0'],
    ['1', '1', ''],
  ])
    expect(
      evaluatePath(lines, () => undefined, source(values)),
    ).toBeUndefined();
  for (const bad of [
    branch.replace(' OR ', ' AND '),
    branch.replace('NOT ', ''),
    branch.replace(' AND ' + c, ''),
    branch + ' OR ' + a,
  ])
    expect(parseOutputPath(selector + show(bad), true, true)).toBeUndefined();
  expect(
    parseOutputPath(selector + show(branch) + '\n' + show(c), true, true),
  ).toBeUndefined();
});
