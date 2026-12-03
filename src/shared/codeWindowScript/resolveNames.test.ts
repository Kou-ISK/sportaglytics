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

  it('reads both authored team names, not their SHOW results, across template edits', () => {
    const home = { ...anchor, scriptSource: 'SHOW "visitor"' };
    const away = {
      id: 'away',
      name: 'Visitor',
      scriptIdentifier: 'team-b',
      scriptSource: '$v = "RENAME"\nSHOW $v',
    };
    const awayAction = {
      id: 'away-lo',
      name: 'Lineout',
      scriptSource: 'RENAME #"team-b" + " LO"',
    };
    const evaluate = (name: string) =>
      resolveCodeWindowNames([awayAction, reference, { ...home, name }, away]);
    const first = evaluate('First');
    const second = evaluate('Second');
    expect(first.get(home.id)).toMatchObject({ effects: { show: 'visitor' } });
    expect(first.get(reference.id)).toMatchObject({
      effects: { rename: 'First Scrum' },
    });
    expect(second.get(reference.id)).toMatchObject({
      effects: { rename: 'Second Scrum' },
    });
    expect(second.get(awayAction.id)).toMatchObject({
      effects: { rename: 'Visitor LO' },
    });
  });

  it('does not trust imported or unsupported scripts, even those starting with SHOW', () => {
    for (const candidate of [
      { ...anchor, scriptSource: 'SHOW "Ready"', skipEvaluation: true },
      { ...anchor, scriptSource: 'SHOW "Ready"\nPUSH BUTTON DOWN "X"' },
      { ...anchor, scriptSource: 'SHOW "Ready"\nRENAME "Maybe"' },
    ]) {
      const result = resolveCodeWindowNames([candidate, reference]);
      expect(result.get(reference.id)).toMatchObject({
        status: 'blocked',
        issue: { code: 'scripted-dependency' },
      });
    }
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
