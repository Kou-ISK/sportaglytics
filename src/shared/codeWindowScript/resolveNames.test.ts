import { describe, expect, it } from 'vitest';
import { resolveCodeWindowNames } from './resolveNames';

describe('editable Code Window name-only evaluation', () => {
  const reference = {
    id: 'scrum-identity',
    name: 'Default Scrum',
    scriptSource:
      '$a = BUTTON NAME #"team-a"\nRENAME $a + " Scrum"\nSHOW "Ready"',
  };
  const anchor = {
    id: 'team-a-identity',
    name: 'First',
    scriptIdentifier: 'team-a',
  };

  it('reevaluates edits to an anchor; never changes the source or button identity', () => {
    const old = resolveCodeWindowNames([anchor, reference]);
    const next = resolveCodeWindowNames([
      { ...anchor, name: 'Second' },
      reference,
    ]);

    expect(old.get(anchor.id)).toEqual({ status: 'original' });
    expect(old.get(reference.id)).toEqual({
      status: 'resolved',
      effects: { rename: 'First Scrum', show: 'Ready' },
    });
    expect(next.get(reference.id)).toEqual({
      status: 'resolved',
      effects: { rename: 'Second Scrum', show: 'Ready' },
    });
    expect(reference.name).toBe('Default Scrum');
  });

  it('blocks ambiguity, unsupported commands, cross-window fallback and dependency chains', () => {
    const cases = [
      [[anchor, { ...anchor, id: 'duplicate' }, reference], 'ambiguous-id'],
      [
        [{ ...anchor, scriptSource: 'RENAME "Different"' }, reference],
        'scripted-dependency',
      ],
      [
        [{ ...anchor, scriptSource: 'RENAME #"team-a"' }],
        'scripted-dependency',
      ],
      [
        [
          anchor,
          { ...reference, scriptSource: 'RENAME #"team-a" IN WINDOW "Other"' },
        ],
        'unsupported',
      ],
      [
        [
          anchor,
          {
            ...reference,
            scriptSource: 'RENAME #"team-a"\nPUSH BUTTON DOWN "A"',
          },
        ],
        'unsupported',
      ],
    ] as const;
    for (const [buttons, code] of cases) {
      expect(
        resolveCodeWindowNames(buttons).get(buttons.at(-1)!.id),
      ).toMatchObject({
        status: 'blocked',
        issue: { code },
      });
    }
  });
});
