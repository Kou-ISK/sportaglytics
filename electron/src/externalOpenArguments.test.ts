import { expect, it } from 'vitest';
import {
  getExternalOpenArguments,
  isExternalPackagePath,
} from './externalOpenArguments';

it('identifies conversions as package opens, not playlist opens', () => {
  expect(isExternalPackagePath('/matches/Team A.SCPKG')).toBe(true);
  expect(isExternalPackagePath('/matches/Team B.stpkg')).toBe(true);
  expect(isExternalPackagePath('/matches/Team C.SCVideo')).toBe(true);
  expect(isExternalPackagePath('/matches/Legacy')).toBe(true);
  for (const file of [
    'archive.sczip',
    'tags.xml',
    'template.CWcode2SC',
    'notes.json',
  ]) {
    expect(isExternalPackagePath(file)).toBe(false);
  }
});

it('preserves recognized arguments and rejects flags and unsupported extensions', () => {
  const paths = [
    '/試合/Team A.SCPKG',
    'Team B.stpkg',
    'Team C.SCVideo',
    'playlist.STPL',
    'code.STCW',
    '/試合/Native Board.CWcode2SC',
    'dashboard.stad',
    'legacy.json',
  ];
  expect(
    getExternalOpenArguments([
      'electron',
      '--profile=some.scpkg',
      ...paths,
      'archive.sczip',
      'tags.xml',
      'match.scpkg.zip',
    ]),
  ).toEqual(paths);
});
