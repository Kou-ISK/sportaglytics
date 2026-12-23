import { expect, it } from 'vitest';
import { rewriteButtonText } from './rewriteButtonText';

const reference = {
  kind: 'reference' as const,
  ids: new Map([['src', 'dest']]),
  destinations: new Set(['dest']),
};

it('edits only complete ID atoms, retaining comments, same-text literals and line breaks', () => {
  const source = `// #"src"\r\n$name = BUTTON NAME 'src'\r\nRENAME $name + "src"\r\nSHOW @"src" + BUTTON "src" + #"src2"`;
  expect(rewriteButtonText(source, reference)).toBe(
    `// #"src"\r\n$name = BUTTON NAME 'dest'\r\nRENAME $name + "src"\r\nSHOW @"dest" + BUTTON "dest" + #"src2"`,
  );
  for (const text of [
    'SHOW CODE "src"',
    'UNKNOWN #"src"',
    'SHOW #"dest"',
    'IF (BUTTON #"src" STATE=1, RENAME "On")',
  ])
    expect(rewriteButtonText(text, reference)).toBeNull();
});

it('never replaces an expression or silently skips a matching comment or reference', () => {
  const literal = {
    kind: 'literal' as const,
    needle: 'Old',
    replacement: '$&',
  };
  expect(rewriteButtonText('RENAME GROUP "Old Old"\nSHOW "Old"', literal)).toBe(
    'RENAME GROUP "$& $&"\nSHOW "$&"',
  );
  for (const text of [
    '// Old\nSHOW "Old"',
    'SHOW #"Old" + "Old"',
    '$s = "Old"\nSHOW $s',
    'SHOW "Old"\nUNKNOWN',
    'SHOW "Old"\nSHOW #"Old2"',
  ])
    expect(rewriteButtonText(text, literal)).toBeNull();
});
